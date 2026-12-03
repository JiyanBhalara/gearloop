import { httpError } from './helpers.js';
import { isUuid } from './auth.js';

// Customer accounts live in Supabase Auth. This server never sees a password: the browser signs in with Supabase
// and sends us the access token, and we ask Supabase who it belongs to.

// Public values only (the project URL and the anon key). Without them, accounts are switched off but guests still work.
export function authSettings(env = process.env) {
  const anonKey = env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !anonKey) return null;
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== 'https:') return null;
    return { url: url.origin, anonKey };
  } catch {
    return null;
  }
}

const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/;
export const bearerToken = (header) => (typeof header === 'string' ? BEARER.exec(header)?.[1] : undefined);

// A login token is a JWT whose payload carries its expiry. Garbage and expired tokens are turned away here, so
// someone sending random "Bearer" values can't make us call Supabase (and trip its rate limit) for each one.
// This does not prove the token is genuine: Supabase still decides that.
export function tokenLooksUsable(token, now = new Date()) {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return Boolean(payload) && typeof payload === 'object' && Number.isFinite(payload.exp) && payload.exp * 1000 > now.getTime();
  } catch {
    return false;
  }
}

// Returns { id, email, name }, or null if Supabase says the token isn't valid. Throws 503 if Supabase can't answer.
export async function userFromToken(token, { settings = authSettings(), fetchImpl = fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(`${settings.url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: settings.anonKey },
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw httpError(503, 'Accounts are temporarily unavailable');
  }
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw httpError(503, 'Accounts are temporarily unavailable');
  const body = await res.json().catch(() => null);
  if (!body || !isUuid(body.id) || typeof body.email !== 'string') return null;
  const name = typeof body.user_metadata?.name === 'string' ? body.user_metadata.name : '';
  return { id: body.id, email: body.email, name };
}

// No Authorization header: a guest (null). A header that is present but bad is a 401, so a customer whose
// login expired is told so instead of being quietly treated as a guest and losing the link to their account.
export async function optionalUser(req, deps = {}) {
  const header = req.get('authorization');
  if (header === undefined) return null;
  const settings = 'settings' in deps ? deps.settings : authSettings();
  if (!settings) throw httpError(503, 'Accounts are not set up on this server');
  const token = bearerToken(header);
  if (!token || !tokenLooksUsable(token)) throw httpError(401, 'Please log in again');
  const user = await userFromToken(token, { ...deps, settings });
  if (!user) throw httpError(401, 'Please log in again');
  return user;
}

export async function requireUser(req, deps = {}) {
  const user = await optionalUser(req, deps);
  if (!user) throw httpError(401, 'Please log in');
  return user;
}
