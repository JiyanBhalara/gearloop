import { getConfig } from './api.js';

// Login for customers, using Supabase Auth directly from the browser. Passwords go to Supabase and never to our
// server. The session (access token, refresh token, name, email) is kept in localStorage, like the cart.
// Our server only ever receives the access token, and asks Supabase who it belongs to.

const STORAGE_KEY = 'gearloop-session';
const REFRESH_MARGIN_S = 60; // renew the access token when it has under a minute left

function isValidSession(s) {
  return Boolean(s) && typeof s.accessToken === 'string' && typeof s.refreshToken === 'string'
    && Number.isFinite(s.expiresAt) && typeof s.email === 'string' && typeof s.name === 'string';
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return isValidSession(saved) ? saved : null;
  } catch {
    return null; // missing, corrupted or edited by hand: treat as logged out
  }
}

function save(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Could not save the login:', err.message); // private mode: the login lasts until the page is closed
  }
  window.dispatchEvent(new Event('session:change'));
}

// Read from storage each time, so a login or logout in another tab is seen straight away.
export const getSession = () => load();
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY || e.key === null) window.dispatchEvent(new Event('session:change'));
});

// ---------- talking to Supabase Auth ----------

let configPromise;
async function authBase() {
  configPromise ??= getConfig();
  const { supabaseUrl, supabaseAnonKey } = await configPromise;
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Accounts are not set up on this server yet.');
  return { url: `${supabaseUrl}/auth/v1`, key: supabaseAnonKey };
}

async function authRequest(path, body, accessToken) {
  const { url, key } = await authBase();
  const res = await fetch(`${url}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(friendlyError(data)), { status: res.status });
  return data;
}

// Supabase's own messages are fine for people, except a few that are worth rewording.
function friendlyError(data) {
  const text = data.error_description || data.msg || data.message || 'Something went wrong. Please try again.';
  if (/invalid login credentials/i.test(text)) return 'Wrong email or password.';
  // One message whether or not the email exists, so the form can't be used to find out who has an account.
  if (/already registered|already been registered/i.test(text)) return "We couldn't create that account. If you already have one, try logging in.";
  if (/rate limit|too many/i.test(text)) return 'Too many tries. Please wait a few minutes and try again.';
  return text;
}

// Turns Supabase's reply into the small object we keep. Returns null if the reply has no session in it.
function toSession(data) {
  if (!data?.access_token || !data?.refresh_token) return null;
  const expiresAt = data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600);
  const user = data.user ?? {};
  const name = typeof user.user_metadata?.name === 'string' ? user.user_metadata.name : '';
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt, email: user.email ?? '', name };
}

// ---------- public functions ----------

// Returns { needsConfirmation: true } if the project still requires an email confirmation first.
export async function signUp({ name, email, password }) {
  const data = await authRequest('/signup', { email, password, data: { name } });
  const session = toSession(data);
  if (!session) return { needsConfirmation: true };
  save(session);
  return { needsConfirmation: false };
}

export async function signIn({ email, password }) {
  const session = toSession(await authRequest('/token?grant_type=password', { email, password }));
  if (!session) throw new Error('Login failed. Please try again.');
  save(session);
}

export async function signOut() {
  const session = load();
  save(null); // logged out here no matter what happens next
  if (!session) return;
  try {
    // scope=local ends only this device's session, so being logged in on another device isn't affected.
    await authRequest('/logout?scope=local', {}, session.accessToken); // best effort
  } catch (err) {
    console.warn('Logout was only done on this device:', err.message);
  }
}

// Renews the access token. Two tabs doing it at once would burn the same refresh token twice, so take a lock
// (where the browser has one) and re-read the session once inside it: the other tab may already have renewed it.
async function renew() {
  const run = async () => {
    const session = load();
    if (!session) return null;
    if (session.expiresAt - Date.now() / 1000 > REFRESH_MARGIN_S) return session.accessToken;
    try {
      const renewed = toSession(await authRequest('/token?grant_type=refresh_token', { refresh_token: session.refreshToken }));
      if (!renewed) throw Object.assign(new Error('No session'), { status: 400 });
      save({ ...renewed, name: renewed.name || session.name, email: renewed.email || session.email });
      return renewed.accessToken;
    } catch (err) {
      // Only a refusal ends the login. A network hiccup or a Supabase outage keeps it, and the caller is told to retry.
      if (err.status >= 400 && err.status < 500) {
        save(null);
        return null;
      }
      throw new Error("We couldn't reach the login service. Please try again in a moment.");
    }
  };
  return navigator.locks ? navigator.locks.request('gearloop-session-refresh', run) : run();
}

// A token that is good for at least another minute, renewed if needed. Null means "not logged in (any more)".
// Throws if the login service can't be reached, so a logged-in customer is never quietly treated as a guest.
export async function getAccessToken() {
  const session = load();
  if (!session) return null;
  if (session.expiresAt - Date.now() / 1000 > REFRESH_MARGIN_S) return session.accessToken;
  return renew();
}

// Only same-site pages we know about, so "?next=" can't send someone to another site after logging in.
const NEXT_PAGES = ['/my-orders.html', '/checkout.html', '/cart.html', '/index.html'];
export const safeNext = (value) => (NEXT_PAGES.includes(value) ? value : '/my-orders.html');
