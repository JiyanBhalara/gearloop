import { createHash, timingSafeEqual } from 'node:crypto';

// Helpers for the private order link and the admin key. No Express or database here, so they are easy to test.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ANYWHERE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const isUuid = (value) => typeof value === 'string' && UUID.test(value);

const MIN_ADMIN_KEY_LENGTH = 16;

// Refuses short keys, so a copied placeholder or a word like "admin" can't be the only thing guarding customer data.
export const adminKeyIsStrongEnough = (key) => typeof key === 'string' && key.length >= MIN_ADMIN_KEY_LENGTH;

// Compares the key from the request with ADMIN_KEY. Fails closed: no configured key means nobody gets in.
// Both sides are hashed first, so timingSafeEqual gets equal-length input and the key's length isn't leaked.
export function adminKeyMatches(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || expected === '') return false;
  const digest = (text) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

// The confirmation link is the customer's only proof of access, so keep it out of the request log.
export const redactTokens = (url) => url.replace(UUID_ANYWHERE, '[token]');
