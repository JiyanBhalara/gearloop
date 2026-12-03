import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrder, insertPendingOrder, markPaid, deleteStaleOrphans, markReturned, findRentalCredits, findOrderByPaypalId, listOrdersForUser, captureAndMarkPaid } from '../src/orders.js';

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
  assert.deepEqual(lineInserts[1].params, [1005, 4, 'Tent', 'Buy used (like new)', 15900, 2, 0, null]); // last two: no credit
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

// ---------- rent-to-own credit and damage protection ----------

const TOKEN = '3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b';

test('keeps only the proof of a rental credit (token and item id), never the amount from the browser', () => {
  const body = good();
  body.items[1].credit = { token: TOKEN, itemId: 7, cents: 99999 };
  const order = validateOrder(body, NOW);
  assert.deepEqual(order.items[1], { optionId: 4, quantity: 2, credit: { token: TOKEN, itemId: 7 } });
  assert.deepEqual(order.items[0], { optionId: 1, quantity: 1 }); // no credit key when none was sent
});

test('damageProtection defaults to false and must be a real boolean', () => {
  assert.equal(validateOrder(good(), NOW).damageProtection, false);
  assert.equal(validateOrder({ ...good(), damageProtection: true }, NOW).damageProtection, true);
  rejects({ ...good(), damageProtection: 'yes' }, /protection/i);
  rejects({ ...good(), damageProtection: 1 }, /protection/i);
});

test('rejects a malformed rental credit', () => {
  const withCredit = (credit) => { const b = good(); b.items[0].credit = credit; return b; };
  rejects(withCredit('abc'), /credit/i);
  rejects(withCredit({ token: 'not-a-uuid', itemId: 7 }), /credit/i);
  rejects(withCredit({ token: TOKEN, itemId: 'seven' }), /credit/i);
  rejects(withCredit({ token: TOKEN, itemId: 0 }), /credit/i);
  rejects(withCredit({ token: TOKEN, itemId: 2_147_483_648 }), /credit/i);
  rejects(withCredit({ token: TOKEN }), /credit/i);
});

test('rejects using the same rental credit twice in one order', () => {
  const body = good();
  body.items[0].credit = { token: TOKEN, itemId: 7 };
  body.items[1].credit = { token: TOKEN, itemId: 7 };
  rejects(body, /credit/i);
});

// ---------- insertPendingOrder: credit and protection (fake database, queries answered in order) ----------

const BUY_TENT = { id: 5, productId: 10, kind: 'buy', rentalDays: null, condition: 'good', priceCents: 12000, productName: 'Tent' };
const RENT_TENT = { id: 1, productId: 10, kind: 'rent', rentalDays: 3, condition: null, priceCents: 2500, productName: 'Tent' };
const day = 24 * 60 * 60 * 1000;
const source = (patch = {}) => ({ id: 7, unitPriceCents: 2500, quantity: 1, productId: 10, returnedAt: new Date(NOW.getTime() - day), ...patch });
const orderWith = (items, extra = {}) => validateOrder({ ...good(), items, ...extra }, NOW);
const creditItem = { optionId: 5, quantity: 1, credit: { token: TOKEN, itemId: 7 } };
const deletes = (db) => db.calls.filter((c) => /DELETE FROM orders/.test(c.sql));

test('a valid rental credit comes off the price, and is saved on the purchase line', async () => {
  const db = fakeDb([{ rows: [BUY_TENT] }, { rows: [source()] }, { rows: [] }, { rows: [{ id: 1010, orderNumber: 'GL-1010' }] }]);
  const result = await insertPendingOrder(db, orderWith([creditItem]), NOW);
  assert.deepEqual(result, { id: 1010, orderNumber: 'GL-1010', totalCents: 12000 - 2500 }); // $120 item, $25 credit: $95
  const line = db.calls.find((c) => c.sql.includes('INSERT INTO order_items'));
  assert.deepEqual(line.params.slice(-2), [2500, 7]); // credit_cents, credit_source_item_id
});

test('the credit is looked up with the private token, and only after that is an earlier unpaid attempt removed', async () => {
  const db = fakeDb([{ rows: [BUY_TENT] }, { rows: [source()] }, { rows: [] }, { rows: [{ id: 1010, orderNumber: 'GL-1010' }] }]);
  await insertPendingOrder(db, orderWith([creditItem]), NOW);
  const sourceQuery = db.calls[1];
  assert.match(sourceQuery.sql, /public_token = \$2/);
  assert.match(sourceQuery.sql, /status = 'paid'/);
  assert.match(sourceQuery.sql, /FOR UPDATE/);
  assert.deepEqual(sourceQuery.params, [7, TOKEN]);
  assert.match(db.calls[2].sql, /DELETE FROM orders WHERE status = 'pending'/); // never touches a paid order
});

test('a wrong token or an already used credit is refused, and deletes nothing', async () => {
  const db = fakeDb([{ rows: [BUY_TENT] }, { rows: [] }]); // the lookup finds nothing
  await assert.rejects(insertPendingOrder(db, orderWith([creditItem]), NOW), (e) => e.status === 400 && /credit/i.test(e.message));
  assert.equal(deletes(db).length, 0); // someone guessing an item id can't wipe another buyer's pending order
});

test('a credit for a different product is refused', async () => {
  const db = fakeDb([{ rows: [BUY_TENT] }, { rows: [source({ productId: 99 })] }]);
  await assert.rejects(insertPendingOrder(db, orderWith([creditItem]), NOW), (e) => e.status === 400 && /different item/.test(e.message));
  assert.equal(deletes(db).length, 0);
});

test('a credit is refused before the rental is returned, and after 14 days', async () => {
  const notReturned = fakeDb([{ rows: [BUY_TENT] }, { rows: [source({ returnedAt: null })] }]);
  await assert.rejects(insertPendingOrder(notReturned, orderWith([creditItem]), NOW), (e) => e.status === 400 && /not been returned/.test(e.message));
  const expired = fakeDb([{ rows: [BUY_TENT] }, { rows: [source({ returnedAt: new Date(NOW.getTime() - 15 * day) })] }]);
  await assert.rejects(insertPendingOrder(expired, orderWith([creditItem]), NOW), (e) => e.status === 400 && /expired/.test(e.message));
  assert.equal(deletes(expired).length + deletes(notReturned).length, 0);
});

test('a credit only applies to buying, not to renting', async () => {
  const db = fakeDb([{ rows: [RENT_TENT] }]);
  const item = { optionId: 1, quantity: 1, credit: { token: TOKEN, itemId: 7 } };
  await assert.rejects(insertPendingOrder(db, orderWith([item]), NOW), (e) => e.status === 400);
  assert.equal(db.calls.length, 1); // stopped before looking up the credit
});

test('an order that credit would make free is refused', async () => {
  const db = fakeDb([{ rows: [BUY_TENT] }, { rows: [source({ unitPriceCents: 20000 })] }, { rows: [] }]);
  await assert.rejects(insertPendingOrder(db, orderWith([creditItem]), NOW), (e) => e.status === 400 && /\$0/.test(e.message));
  assert.equal(db.calls.some((c) => c.sql.includes('INSERT INTO orders')), false);
});

test('damage protection is $5 per rented item and is saved with the order', async () => {
  const db = fakeDb([{ rows: [RENT_TENT] }, { rows: [{ id: 1011, orderNumber: 'GL-1011' }] }]);
  const result = await insertPendingOrder(db, orderWith([{ optionId: 1, quantity: 2 }], { damageProtection: true }), NOW);
  assert.equal(result.totalCents, 2 * 2500 + 2 * 500); // two tents plus $10 protection
  const insert = db.calls.find((c) => c.sql.includes('INSERT INTO orders'));
  assert.equal(insert.params[4], 1000); // damage_protection_cents
});

// ---------- marking a rental returned, and reading the credits a customer can use ----------

test('markReturned stamps a paid rental order and returns when', async () => {
  const done = { orderNumber: 'GL-1010', returnedAt: new Date('2026-12-03T15:00:00Z') };
  const db = fakeDb([{ rows: [done] }]);
  assert.deepEqual(await markReturned(db, 'GL-1010'), done);
  assert.match(db.calls[0].sql, /status = 'paid'/);
  assert.match(db.calls[0].sql, /returned_at IS NULL/); // can't be stamped twice
  assert.match(db.calls[0].sql, /po\.kind = 'rent'/); // only orders that contain a rental
});

test('markReturned explains why it could not', async () => {
  const why = async (row) => {
    const db = fakeDb([{ rows: [] }, { rows: row ? [row] : [] }]);
    return markReturned(db, 'GL-1010').then(() => null, (e) => e);
  };
  assert.equal((await why(undefined)).status, 404);
  assert.equal((await why({ status: 'pending', returnedAt: null, hasRentals: true })).status, 409);
  assert.match((await why({ status: 'paid', returnedAt: new Date(), hasRentals: true })).message, /already/);
  assert.match((await why({ status: 'paid', returnedAt: null, hasRentals: false })).message, /no rental/);
});

test('markReturned ignores anything that is not an order number', async () => {
  const db = fakeDb([]);
  for (const bad of ['1010', "GL-1; DROP TABLE orders", 'gl-1010', '', undefined]) {
    await assert.rejects(markReturned(db, bad), (e) => e.status === 404);
  }
  assert.equal(db.calls.length, 0); // never reached the database
});

test('findRentalCredits lists only credits that are still inside the 14 days, with the ways to buy', async () => {
  const returned = (days) => new Date(NOW.getTime() - days * day);
  const db = fakeDb([
    { rows: [
      { itemId: 7, productName: 'Tent', slug: 'tent', productId: 10, rentalCents: 2500, returnedAt: returned(1) },
      { itemId: 8, productName: 'Stove', slug: 'stove', productId: 11, rentalCents: 900, returnedAt: returned(20) }, // expired
    ] },
    { rows: [{ id: 5, productId: 10, kind: 'buy', rentalDays: null, condition: 'good', priceCents: 12000 }] },
  ]);
  const credits = await findRentalCredits(db, TOKEN, NOW);
  assert.equal(credits.length, 1);
  assert.equal(credits[0].itemId, 7);
  assert.equal(credits[0].creditCents, 2500);
  assert.equal(credits[0].expiresAt.toISOString(), '2026-12-15T05:00:00.000Z');
  assert.deepEqual(credits[0].buyOptions, [{ id: 5, kind: 'buy', label: 'Buy used (good)', priceCents: 12000 }]);
  assert.match(db.calls[0].sql, /public_token = \$1/);
  assert.match(db.calls[0].sql, /returned_at IS NOT NULL/);
});

test('findRentalCredits skips the second query when nothing is usable', async () => {
  const db = fakeDb([{ rows: [] }]);
  assert.deepEqual(await findRentalCredits(db, TOKEN, NOW), []);
  assert.equal(db.calls.length, 1);
});

test('findOrderByPaypalId can lock the order row so a capture and a replacing checkout take turns', async () => {
  const locked = fakeDb([{ rows: [] }]);
  await findOrderByPaypalId(locked, 'PAYPAL123', { lock: true });
  assert.match(locked.calls[0].sql, /FOR UPDATE\s*$/);

  const plain = fakeDb([{ rows: [] }]);
  await findOrderByPaypalId(plain, 'PAYPAL123');
  assert.doesNotMatch(plain.calls[0].sql, /FOR UPDATE/);
});

test('markPaid says so when the order row is gone', async () => {
  const db = fakeDb([{ rows: [] }, { rows: [] }]);
  assert.equal(await markPaid(db, 1005, 'CAP1'), undefined); // the capture route turns this into an explicit error
});

// ---------- accounts: orders belong to a logged-in user ----------

const USER_ID = '3f2b8c1e-9d4a-4e7b-8a1c-0b5d6e7f8a9b';

test('a logged-in checkout saves the user id with the order; a guest saves null', async () => {
  const make = async (extra) => {
    const db = fakeDb([{ rows: [RENT_TENT] }, { rows: [{ id: 1012, orderNumber: 'GL-1012' }] }]);
    // userId is added after validation, the way the route does it with the verified login token.
    await insertPendingOrder(db, { ...orderWith([{ optionId: 1, quantity: 1 }]), ...extra }, NOW);
    return db.calls.find((c) => c.sql.includes('INSERT INTO orders'));
  };
  const member = await make({ userId: USER_ID });
  assert.match(member.sql, /user_id/);
  assert.equal(member.params[5], USER_ID);
  assert.equal((await make({})).params[5], null);
});

test('listOrdersForUser returns only the user’s PAID orders, newest first, with the private link token', async () => {
  const rows = [{ orderNumber: 'GL-1012', publicToken: 'tok', items: [] }];
  const db = fakeDb([{ rows }]);
  assert.deepEqual(await listOrdersForUser(db, USER_ID), rows);
  const { sql, params } = db.calls[0];
  assert.match(sql, /o\.user_id = \$1/);
  assert.match(sql, /o\.status = 'paid'/);
  assert.match(sql, /ORDER BY o\.id DESC/);
  assert.match(sql, /public_token AS "publicToken"/);
  assert.equal(params[0], USER_ID);
});

test('a user id sent in the request body is ignored (it only comes from the login token)', () => {
  assert.equal('userId' in orderWith([{ optionId: 1, quantity: 1 }], { userId: USER_ID }), false);
});

// ---------- capture: one transaction, row locked, nothing taken twice ----------

// A fake pool: connect() gives a client that logs every query and whether it was released (and how).
function fakePool(answers, { failRollback = false } = {}) {
  const log = [];
  const client = {
    async query(sql) {
      const kind = sql.trim().split(/\s+/)[0].toUpperCase();
      log.push(kind);
      if (kind === 'ROLLBACK' && failRollback) throw new Error('connection lost');
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(kind)) return { rows: [] };
      return answers.shift() ?? { rows: [] };
    },
    release(broken) { log.push(`RELEASE${broken ? '(broken)' : ''}`); },
  };
  return { log, connect: async () => client };
}
const PENDING = { id: 7, orderNumber: 'GL-1007', publicToken: 'tok', totalCents: 3500, status: 'pending' };
const PAID = { ...PENDING, status: 'paid' };
const deps = (log, over = {}) => ({
  capture: async () => { log.push('PAYPAL_CAPTURE'); return { fake: 'paypal order' }; },
  verify: () => ({ id: 'CAP1' }),
  ...over,
});

test('captureAndMarkPaid captures inside the transaction, then records the payment and commits', async () => {
  const pool = fakePool([{ rows: [PENDING] }, { rows: [PAID] }]); // lookup, then the UPDATE
  const result = await captureAndMarkPaid(pool, 'PAYPAL123', deps(pool.log));
  assert.deepEqual(result, PAID);
  assert.deepEqual(pool.log, ['BEGIN', 'SELECT', 'PAYPAL_CAPTURE', 'UPDATE', 'COMMIT', 'RELEASE']);
});

test('captureAndMarkPaid does not charge twice when the order is already paid', async () => {
  const pool = fakePool([{ rows: [PAID] }]);
  assert.deepEqual(await captureAndMarkPaid(pool, 'PAYPAL123', deps(pool.log)), PAID);
  assert.equal(pool.log.includes('PAYPAL_CAPTURE'), false);
  assert.deepEqual(pool.log, ['BEGIN', 'SELECT', 'COMMIT', 'RELEASE']);
});

test('captureAndMarkPaid: unknown PayPal order is a 404 and the transaction is rolled back', async () => {
  const pool = fakePool([{ rows: [] }]);
  await assert.rejects(captureAndMarkPaid(pool, 'NOSUCH123', deps(pool.log)), (e) => e.status === 404);
  assert.deepEqual(pool.log, ['BEGIN', 'SELECT', 'ROLLBACK', 'RELEASE']);
});

test('captureAndMarkPaid: a capture that fails verification records nothing', async () => {
  const pool = fakePool([{ rows: [PENDING] }]);
  const verify = () => { throw Object.assign(new Error('Payment does not match this order'), { status: 409 }); };
  await assert.rejects(captureAndMarkPaid(pool, 'PAYPAL123', deps(pool.log, { verify })), (e) => e.status === 409);
  assert.equal(pool.log.includes('UPDATE'), false);
  assert.deepEqual(pool.log.slice(-2), ['ROLLBACK', 'RELEASE']);
});

test('captureAndMarkPaid: money taken but no order row to update is an explicit 500, never a silent success', async () => {
  const pool = fakePool([{ rows: [PENDING] }, { rows: [] }, { rows: [] }]); // lookup; UPDATE matches nothing; re-read finds nothing
  await assert.rejects(captureAndMarkPaid(pool, 'PAYPAL123', deps(pool.log)), (e) => e.status === 500 && /could not be saved/.test(e.message));
  assert.equal(pool.log.includes('COMMIT'), false);
});

test('captureAndMarkPaid throws a dead connection away instead of reusing it', async () => {
  const pool = fakePool([{ rows: [] }], { failRollback: true });
  await assert.rejects(captureAndMarkPaid(pool, 'NOSUCH123', deps(pool.log)), (e) => e.status === 404); // the original error wins
  assert.equal(pool.log.at(-1), 'RELEASE(broken)');
});
