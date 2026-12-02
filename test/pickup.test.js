import test from 'node:test';
import assert from 'node:assert/strict';
import { getPickupSlots, isValidPickupSlot } from '../src/pickup.js';

// Wed 2 Dec 2026, midnight in New York (EST = UTC-5).
const WED_MIDNIGHT = new Date('2026-12-02T05:00:00Z');
const iso = (slots) => slots.map((s) => s.toISOString());

test('first slot on a weekday is 10:00 campus time', () => {
  assert.equal(getPickupSlots(WED_MIDNIGHT)[0].toISOString(), '2026-12-02T15:00:00.000Z'); // 10:00 EST
});

test('skips slots that are already in the past', () => {
  const now = new Date('2026-12-02T20:00:00Z'); // 3:00 PM in New York
  assert.equal(getPickupSlots(now)[0].toISOString(), '2026-12-02T20:30:00.000Z'); // 3:30 PM
});

test('Monday to Friday: last pickup is 5:30 PM (30 minutes before the 6 PM close)', () => {
  const friday = iso(getPickupSlots(WED_MIDNIGHT)).filter((s) => s.startsWith('2026-12-04'));
  assert.equal(friday.at(-1), '2026-12-04T22:30:00.000Z'); // 5:30 PM EST
  assert.equal(friday.length, 16); // 10:00, 10:30 ... 17:30
});

test('Saturday: 10:00 to 1:30 PM only (2 PM close)', () => {
  const saturday = iso(getPickupSlots(WED_MIDNIGHT)).filter((s) => s.startsWith('2026-12-05'));
  assert.equal(saturday[0], '2026-12-05T15:00:00.000Z');
  assert.equal(saturday.at(-1), '2026-12-05T18:30:00.000Z'); // 1:30 PM EST
  assert.equal(saturday.length, 8);
});

test('Sunday has no slots', () => {
  const sunday = iso(getPickupSlots(WED_MIDNIGHT)).filter((s) => s.startsWith('2026-12-06'));
  assert.deepEqual(sunday, []);
});

test('uses New York time across the daylight saving change (clocks spring forward on 8 Mar 2026)', () => {
  const slots = iso(getPickupSlots(new Date('2026-03-06T12:00:00Z')));
  assert.ok(slots.includes('2026-03-06T15:00:00.000Z')); // Fri 10:00 EST
  assert.ok(slots.includes('2026-03-09T14:00:00.000Z')); // Mon 10:00 EDT, one hour earlier in UTC than in winter
  assert.ok(!slots.includes('2026-03-09T13:30:00.000Z')); // 9:30 EDT is before opening
});

test('a slot is only valid if it is exactly one of the generated times', () => {
  const valid = new Date('2026-12-04T15:00:00Z'); // Fri 10:00 AM
  assert.equal(isValidPickupSlot(valid, WED_MIDNIGHT), true);
  assert.equal(isValidPickupSlot(new Date('2026-12-04T15:15:00Z'), WED_MIDNIGHT), false); // not on a half hour
  assert.equal(isValidPickupSlot(new Date('2026-12-04T22:45:00Z'), WED_MIDNIGHT), false); // 5:45 PM, after last pickup
  assert.equal(isValidPickupSlot(new Date('2026-12-04T14:30:00Z'), WED_MIDNIGHT), false); // 9:30 AM, before opening
  assert.equal(isValidPickupSlot(new Date('2026-12-05T19:00:00Z'), WED_MIDNIGHT), false); // Sat 2:00 PM, closed
  assert.equal(isValidPickupSlot(new Date('2026-12-06T16:00:00Z'), WED_MIDNIGHT), false); // Sunday
  assert.equal(isValidPickupSlot(new Date('2026-12-01T16:00:00Z'), WED_MIDNIGHT), false); // in the past
  assert.equal(isValidPickupSlot(new Date('2027-01-20T16:00:00Z'), WED_MIDNIGHT), false); // too far ahead
});
