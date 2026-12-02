import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrder, insertPendingOrder, markPaid, deleteStaleOrphans } from '../src/orders.js';

const NOW = new Date('2026-12-02T05:00:00Z'); // Wed midnight in New York
const FRIDAY_10AM = '2026-12-04T15:00:00.000Z';
const good = () => ({
  name: '  Sam Rivera ', email: 'sam@example.com', pickupAt: FRIDAY_10AM,
  items: [{ optionId: 1, quantity: 1 }, { optionId: 4, quantity: 2 }],
});
const rejects = (body, message) =>
  assert.throws(() => validateOrder(body, NOW), (err) => err.status === 400 && message.test(err.message));

test('accepts a good order and trims the name', () => {
  const order = validateOrder(good(), NOW);
  assert.equal(order.name, 'Sam Rivera');
  assert.equal(order.pickupAt.toISOString(), FRIDAY_10AM);
});

test('keeps only optionId and quantity from each item (no prices from the browser)', () => {
  const body = good();
  body.items[0].priceCents = 1;
  assert.deepEqual(validateOrder(body, NOW).items[0], { optionId: 1, quantity: 1 });
});

test('rejects a missing name or a bad email', () => {
  rejects({ ...good(), name: '   ' }, /Name/);
  rejects({ ...good(), email: 'not-an-email' }, /email/);
  rejects({ ...good(), email: `${'a'.repeat(250)}@x.com` }, /email/);
});

test('rejects pickup times outside the store hours', () => {
  rejects({ ...good(), pickupAt: '2026-12-06T16:00:00.000Z' }, /pickup/i); // Sunday
  rejects({ ...good(), pickupAt: '2026-12-04T22:45:00.000Z' }, /pickup/i); // 5:45 PM
  rejects({ ...good(), pickupAt: '2026-12-01T16:00:00.000Z' }, /pickup/i); // past
  rejects({ ...good(), pickupAt: 'tomorrow' }, /pickup/i);
  rejects({ ...good(), pickupAt: undefined }, /pickup/i);
  rejects({ ...good(), pickupAt: 12345 }, /pickup/i);
});

test('rejects names and emails that are not plain strings', () => {
  rejects({ ...good(), name: { toString: () => 'x' } }, /Name/);
  rejects({ ...good(), name: ['Sam'] }, /Name/);
  rejects({ ...good(), email: { a: 1 } }, /email/);
  rejects({ ...good(), email: undefined }, /email/);
});

test('rejects option ids that are not valid database ids', () => {
  rejects({ ...good(), items: [{ optionId: 1e21, quantity: 1 }] }, /optionId/);
  rejects({ ...good(), items: [{ optionId: 0, quantity: 1 }] }, /optionId/);
  rejects({ ...good(), items: [{ optionId: -3, quantity: 1 }] }, /optionId/);
  rejects({ ...good(), items: [{ optionId: 2147483648, quantity: 1 }] }, /optionId/);
});

test('rejects bad carts', () => {
  rejects({ ...good(), items: [] }, /Cart/);
  rejects({ ...good(), items: 'x' }, /Cart/);
  rejects({ ...good(), items: [{ optionId: 1, quantity: 6 }] }, /Quantity/);
  rejects({ ...good(), items: [{ optionId: 1, quantity: 0 }] }, /Quantity/);
  rejects({ ...good(), items: [{ optionId: 1.5, quantity: 1 }] }, /optionId/);
  rejects({ ...good(), items: [null] }, /optionId/);
  rejects({ ...good(), items: [{ optionId: 1, quantity: 1 }, { optionId: 1, quantity: 2 }] }, /Duplicate/);
});

// A fake database that records queries and answers from a script.
function fakeDb(answers) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return answers.shift() ?? { rows: [] };
    },
  };
}

test('insertPendingOrder charges the database prices, not the browser ones', async () => {
  const db = fakeDb([
    { rows: [
      { id: 1, kind: 'rent', rentalDays: 3, condition: null, priceCents: 2400, productName: 'Tent' },
      { id: 4, kind: 'buy', rentalDays: null, condition: 'like_new', priceCents: 15900, productName: 'Tent' },
    ] },
    { rows: [{ id: 1005, orderNumber: 'GL-1005' }] },
  ]);
  const result = await insertPendingOrder(db, { ...validateOrder(good(), NOW) });
  assert.deepEqual(result, { id: 1005, orderNumber: 'GL-1005', totalCents: 2400 + 15900 * 2 });
  const lineInserts = db.calls.filter((c) => c.sql.includes('INSERT INTO order_items'));
  assert.equal(lineInserts.length, 2);
  assert.deepEqual(lineInserts[1].params, [1005, 4, 'Tent', 'Buy used (like new)', 15900, 2]);
});

test('insertPendingOrder rejects an option that does not exist', async () => {
  const db = fakeDb([{ rows: [{ id: 1, kind: 'rent', rentalDays: 3, condition: null, priceCents: 2400, productName: 'Tent' }] }]);
  await assert.rejects(insertPendingOrder(db, validateOrder(good(), NOW)), (err) => err.status === 400);
  assert.equal(db.calls.length, 1); // stopped before inserting anything
});

test('the stale-order sweep can never touch an order that has a PayPal id (it might be paid)', async () => {
  const db = fakeDb([{ rows: [] }]);
  await deleteStaleOrphans(db);
  const sql = db.calls[0].sql;
  assert.match(sql, /DELETE FROM orders/);
  assert.match(sql, /status = 'pending'/);
  assert.match(sql, /paypal_order_id IS NULL/);
  assert.match(sql, /interval '1 hour'/);
});

test('markPaid re-reads the order when another request already paid it', async () => {
  const paidRow = { id: 7, orderNumber: 'GL-1007', publicToken: 'abc', totalCents: 100, status: 'paid' };
  const db = fakeDb([{ rows: [] }, { rows: [paidRow] }]); // UPDATE matched nothing, SELECT finds the paid order
  assert.deepEqual(await markPaid(db, 7, 'CAP1'), paidRow);
  assert.match(db.calls[0].sql, /status = 'pending'/); // the update can only ever change a pending order
});
