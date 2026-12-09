import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authSettings, bearerToken, tokenLooksUsable, userFromToken, optionalUser, requireUser } from '../src/users.js';

const SETTINGS = { url: 'https://abc.supabase.co', anonKey: 'anon-key-value' };
// A login token is a JWT: header.payload.signature, where the payload says when it expires.
const jwt = (payload) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2lnbmF0dXJl`;
const NOW = new Date('2026-12-03T12:00:00Z');
// optionalUser reads the real clock, so this token must expire an hour after the real "now". (A fixed date made it expire and the test fail.)
const TOKEN = jwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
const USER_ID = '3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b';
const reply = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const req = (authorization) => ({ get: (name) => (name.toLowerCase() === 'authorization' ? authorization : undefined) });

test('authSettings needs an https URL and a key, and trims a trailing slash', () => {
  assert.deepEqual(authSettings({ SUPABASE_URL: 'https://abc.supabase.co/', SUPABASE_ANON_KEY: 'k' }), { url: 'https://abc.supabase.co', anonKey: 'k' });
  assert.equal(authSettings({ SUPABASE_URL: 'https://abc.supabase.co' }), null);
  assert.equal(authSettings({ SUPABASE_ANON_KEY: 'k' }), null);
  assert.equal(authSettings({ SUPABASE_URL: 'http://abc.supabase.co', SUPABASE_ANON_KEY: 'k' }), null); // not https
  assert.equal(authSettings({ SUPABASE_URL: 'not a url', SUPABASE_ANON_KEY: 'k' }), null);
});

test('bearerToken accepts only a well-formed Bearer header', () => {
  assert.equal(bearerToken(`Bearer ${TOKEN}`), TOKEN);
  for (const bad of [undefined, '', TOKEN, 'Bearer ', 'Bearer a b', 'Basic abc', `Bearer ${'x'.repeat(5000)}`, 'Bearer <script>']) {
    assert.equal(bearerToken(bad), undefined);
  }
});

test('userFromToken asks Supabase and returns id, email and name', async () => {
  let seen;
  const fetchImpl = async (url, options) => {
    seen = { url, options };
    return reply(200, { id: USER_ID, email: 'a@b.co', user_metadata: { name: 'Ann' } })();
  };
  const user = await userFromToken(TOKEN, { settings: SETTINGS, fetchImpl });
  assert.deepEqual(user, { id: USER_ID, email: 'a@b.co', name: 'Ann' });
  assert.equal(seen.url, 'https://abc.supabase.co/auth/v1/user');
  assert.equal(seen.options.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(seen.options.headers.apikey, 'anon-key-value');
});

test('userFromToken returns null for a rejected token and for a bad reply', async () => {
  assert.equal(await userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: reply(401, {}) }), null);
  assert.equal(await userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: reply(403, {}) }), null);
  assert.equal(await userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: reply(200, { id: 'not-a-uuid', email: 'a@b.co' }) }), null);
  assert.equal(await userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: reply(200, null) }), null);
});

test('userFromToken says accounts are down when Supabase is unreachable or errors', async () => {
  const down = async () => { throw new Error('network'); };
  await assert.rejects(userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: down }), (e) => e.status === 503);
  await assert.rejects(userFromToken(TOKEN, { settings: SETTINGS, fetchImpl: reply(500, {}) }), (e) => e.status === 503);
});

test('optionalUser: no header means guest; a bad or rejected token is a 401, never a silent guest', async () => {
  const ok = reply(200, { id: USER_ID, email: 'a@b.co', user_metadata: {} });
  assert.equal(await optionalUser(req(undefined), { settings: SETTINGS, fetchImpl: ok }), null);
  assert.equal((await optionalUser(req(`Bearer ${TOKEN}`), { settings: SETTINGS, fetchImpl: ok })).id, USER_ID);
  await assert.rejects(optionalUser(req('Bearer nope nope'), { settings: SETTINGS, fetchImpl: ok }), (e) => e.status === 401);
  await assert.rejects(optionalUser(req(`Bearer ${TOKEN}`), { settings: SETTINGS, fetchImpl: reply(401, {}) }), (e) => e.status === 401);
});

test('optionalUser says accounts are not set up when the server has no Supabase settings', async () => {
  await assert.rejects(optionalUser(req(`Bearer ${TOKEN}`), { settings: null, fetchImpl: reply(200, {}) }), (e) => e.status === 503);
  assert.equal(await optionalUser(req(undefined), { settings: null, fetchImpl: reply(200, {}) }), null); // guests still work
});

test('requireUser refuses guests', async () => {
  await assert.rejects(requireUser(req(undefined), { settings: SETTINGS, fetchImpl: reply(200, {}) }), (e) => e.status === 401);
});

test('tokenLooksUsable rejects garbage and expired tokens before Supabase is asked', () => {
  assert.equal(tokenLooksUsable(TOKEN, NOW), true);
  assert.equal(tokenLooksUsable(jwt({ exp: Math.floor(NOW.getTime() / 1000) - 1 }), NOW), false); // expired
  assert.equal(tokenLooksUsable(jwt({ sub: 'x' }), NOW), false); // no expiry
  assert.equal(tokenLooksUsable('aaaaaaaaaaaaaaaaaaaaaaaa', NOW), false); // not three parts
  assert.equal(tokenLooksUsable('aaaaaaaaaa.bbbbbbbbbb.cccccccccc', NOW), false); // payload is not JSON
  assert.equal(tokenLooksUsable(`a.${Buffer.from('[1]').toString('base64url')}.c`, NOW), false); // JSON but not an object with exp
});

test('optionalUser does not call Supabase for a token that is expired or garbage', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return reply(200, {})(); };
  const expired = jwt({ exp: 1 });
  await assert.rejects(optionalUser(req(`Bearer ${expired}`), { settings: SETTINGS, fetchImpl }), (e) => e.status === 401);
  await assert.rejects(optionalUser(req('Bearer aaaaaaaaaa.bbbbbbbbbb.cccccccccc'), { settings: SETTINGS, fetchImpl }), (e) => e.status === 401);
  assert.equal(calls, 0);
});
