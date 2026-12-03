import test from 'node:test';
import assert from 'node:assert/strict';
import { adminKeyMatches, adminKeyIsStrongEnough, isUuid, redactTokens } from '../src/auth.js';

test('adminKeyIsStrongEnough rejects short or missing keys', () => {
  assert.equal(adminKeyIsStrongEnough('a-long-random-key-1234'), true);
  assert.equal(adminKeyIsStrongEnough('x'.repeat(16)), true);
  assert.equal(adminKeyIsStrongEnough('x'.repeat(15)), false);
  assert.equal(adminKeyIsStrongEnough('admin'), false);
  assert.equal(adminKeyIsStrongEnough(''), false);
  assert.equal(adminKeyIsStrongEnough(undefined), false);
});

test('adminKeyMatches accepts only the exact key', () => {
  assert.equal(adminKeyMatches('s3cret-key', 's3cret-key'), true);
  assert.equal(adminKeyMatches('s3cret-keY', 's3cret-key'), false);
  assert.equal(adminKeyMatches('s3cret', 's3cret-key'), false); // shorter
  assert.equal(adminKeyMatches('s3cret-key-and-more', 's3cret-key'), false); // longer
});

test('adminKeyMatches fails closed when no key is configured or none is sent', () => {
  assert.equal(adminKeyMatches('anything', undefined), false);
  assert.equal(adminKeyMatches('anything', ''), false);
  assert.equal(adminKeyMatches('', ''), false); // empty must not match empty
  assert.equal(adminKeyMatches(undefined, 's3cret-key'), false);
  assert.equal(adminKeyMatches(['s3cret-key'], 's3cret-key'), false); // a repeated header arrives as an array
});

test('isUuid accepts a UUID and rejects everything else', () => {
  assert.equal(isUuid('3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b'), true);
  assert.equal(isUuid('3F2B8C1E-9D4A-4E7B-8A1C-0B5D6E7F8A9B'), true);
  assert.equal(isUuid('GL-1001'), false);
  assert.equal(isUuid("3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b' OR 1=1"), false);
  assert.equal(isUuid(undefined), false);
  assert.equal(isUuid(['3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b']), false);
});

test('redactTokens hides UUIDs in a logged URL', () => {
  assert.equal(
    redactTokens('/api/orders/by-token/3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b'),
    '/api/orders/by-token/[token]'
  );
  assert.equal(
    redactTokens('/order.html?t=3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b&x=1'),
    '/order.html?t=[token]&x=1'
  );
  assert.equal(redactTokens('/api/products?q=tent'), '/api/products?q=tent');
});
