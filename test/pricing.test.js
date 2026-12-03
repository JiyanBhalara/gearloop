import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAMAGE_PROTECTION_CENTS, CREDIT_WINDOW_DAYS, creditFor, creditExpiresAt, isCreditActive, priceOrder,
} from '../src/pricing.js';

const DAY = 24 * 60 * 60 * 1000;

test('creditFor gives the rental fee, but never more than the price of what is bought', () => {
  // Policy example: a 3-day tent rental for $25, then buying it used for $120, costs $95.
  assert.equal(creditFor({ unitPriceCents: 2500, quantity: 1 }, { unitPriceCents: 12000, quantity: 1 }), 2500);
  // Two units rented, one bought: the credit is capped at the price of the one bought.
  assert.equal(creditFor({ unitPriceCents: 2500, quantity: 2 }, { unitPriceCents: 4000, quantity: 1 }), 4000); // $50 of rental, $40 item
  // A rental fee bigger than the purchase can't create a negative price.
  assert.equal(creditFor({ unitPriceCents: 9000, quantity: 1 }, { unitPriceCents: 3000, quantity: 1 }), 3000);
});

test('a credit lasts 14 days from the return, then expires', () => {
  const returnedAt = new Date('2026-12-03T15:00:00Z');
  assert.equal(CREDIT_WINDOW_DAYS, 14);
  assert.equal(creditExpiresAt(returnedAt).toISOString(), '2026-12-17T15:00:00.000Z');
  assert.equal(isCreditActive(returnedAt, new Date(returnedAt.getTime() + 13 * DAY)), true);
  assert.equal(isCreditActive(returnedAt, new Date(returnedAt.getTime() + 14 * DAY)), false); // exactly 14 days: over
  assert.equal(isCreditActive(returnedAt, new Date(returnedAt.getTime() + 20 * DAY)), false);
});

test('a rental that has not been returned gives no credit', () => {
  assert.equal(isCreditActive(null), false);
  assert.equal(isCreditActive(undefined), false);
});

test('priceOrder adds up items, subtracts credit and adds damage protection per rented unit', () => {
  const lines = [
    { kind: 'rent', unitPriceCents: 2400, quantity: 2, creditCents: 0 },
    { kind: 'buy', unitPriceCents: 12000, quantity: 1, creditCents: 2400 },
  ];
  assert.deepEqual(priceOrder(lines, false), { itemsCents: 16800, creditCents: 2400, protectionCents: 0, totalCents: 14400 });
  // Protection is $5 for each rented unit (2 here), and buying doesn't count.
  assert.equal(DAMAGE_PROTECTION_CENTS, 500);
  assert.deepEqual(priceOrder(lines, true), { itemsCents: 16800, creditCents: 2400, protectionCents: 1000, totalCents: 15400 });
});

test('priceOrder charges no protection when nothing is rented, even if asked', () => {
  const lines = [{ kind: 'buy', unitPriceCents: 5000, quantity: 1, creditCents: 0 }];
  assert.deepEqual(priceOrder(lines, true), { itemsCents: 5000, creditCents: 0, protectionCents: 0, totalCents: 5000 });
});
