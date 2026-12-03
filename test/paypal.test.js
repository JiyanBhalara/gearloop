import test from 'node:test';
import assert from 'node:assert/strict';
import { centsToUsd, usdToCents, verifyCapture, createPaypalOrder, capturePaypalOrder } from '../src/paypal.js';

process.env.PAYPAL_CLIENT_ID = 'test-client-id';
process.env.PAYPAL_CLIENT_SECRET = 'test-secret';
process.env.PAYPAL_API_BASE = 'https://api-m.sandbox.paypal.com';

test('converts cents to a PayPal amount string exactly', () => {
  assert.equal(centsToUsd(35200), '352.00');
  assert.equal(centsToUsd(5), '0.05');
  assert.equal(centsToUsd(1999), '19.99');
});

test('parses PayPal amounts strictly', () => {
  assert.equal(usdToCents('352.00'), 35200);
  assert.equal(usdToCents('0.05'), 5);
  assert.ok(Number.isNaN(usdToCents('352')));
  assert.ok(Number.isNaN(usdToCents('3.5')));
  assert.ok(Number.isNaN(usdToCents('1e3')));
  assert.ok(Number.isNaN(usdToCents(undefined)));
});

// ---------- verifyCapture ----------

const order = { id: 1005, orderNumber: 'GL-1005', totalCents: 35200 };
const paypalOrder = (patch = {}) => ({
  status: 'COMPLETED',
  purchase_units: [{
    custom_id: '1005',
    payments: { captures: [{ id: 'CAP123', status: 'COMPLETED', amount: { currency_code: 'USD', value: '352.00' } }] },
  }],
  ...patch,
});
const rejectsWith = (fn, status) => assert.throws(fn, (err) => err.status === status);

test('verifyCapture returns the capture when everything matches', () => {
  assert.equal(verifyCapture(paypalOrder(), order).id, 'CAP123');
});

test('verifyCapture accepts custom_id on the capture, or no custom_id at all', () => {
  const onCapture = { status: 'COMPLETED', purchase_units: [{ payments: { captures: [
    { id: 'CAP9', status: 'COMPLETED', custom_id: '1005', amount: { currency_code: 'USD', value: '352.00' } }] } }] };
  assert.equal(verifyCapture(onCapture, order).id, 'CAP9');
  const none = { status: 'COMPLETED', purchase_units: [{ payments: { captures: [
    { id: 'CAP8', status: 'COMPLETED', amount: { currency_code: 'USD', value: '352.00' } }] } }] };
  assert.equal(verifyCapture(none, order).id, 'CAP8'); // matched by the PayPal order id we stored ourselves
  onCapture.purchase_units[0].payments.captures[0].custom_id = '999';
  rejectsWith(() => verifyCapture(onCapture, order), 409); // wrong id on the capture is still refused
});

test('verifyCapture refuses a wrong amount, currency, order or status', () => {
  const withCapture = (capture) => paypalOrder({ purchase_units: [{ custom_id: '1005', payments: { captures: [capture] } }] });
  rejectsWith(() => verifyCapture(withCapture({ id: 'C', status: 'COMPLETED', amount: { currency_code: 'USD', value: '351.99' } }), order), 409);
  rejectsWith(() => verifyCapture(withCapture({ id: 'C', status: 'COMPLETED', amount: { currency_code: 'EUR', value: '352.00' } }), order), 409);
  rejectsWith(() => verifyCapture(paypalOrder(), { ...order, id: 999 }), 409); // PayPal order belongs to another order
  rejectsWith(() => verifyCapture(withCapture({ id: 'C', status: 'PENDING', amount: { currency_code: 'USD', value: '352.00' } }), order), 402);
  rejectsWith(() => verifyCapture(paypalOrder({ status: 'APPROVED' }), order), 402);
  rejectsWith(() => verifyCapture({ status: 'COMPLETED', purchase_units: [{ custom_id: '1005' }] }, order), 402); // no capture at all
  rejectsWith(() => verifyCapture(undefined, order), 402);
});

// ---------- calls to PayPal (fetch is replaced, nothing goes over the network) ----------

// Answers by URL and records each call. Restores the real fetch afterwards.
async function withFakePaypal(routes, run) {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method, headers: opts.headers, body: opts.body });
    const route = routes.find((r) => url.endsWith(r.path) && (r.method ?? 'GET') === (opts.method ?? 'GET'));
    if (!route) throw new Error(`unexpected fetch ${opts.method} ${url}`);
    const status = route.status ?? 200;
    return { ok: status < 400, status, json: async () => route.body };
  };
  try { await run(calls); } finally { globalThis.fetch = realFetch; }
}

const tokenRoute = { path: '/v1/oauth2/token', method: 'POST', body: { access_token: 'TOKEN', expires_in: 32400 } };

test('createPaypalOrder sends exactly the server total, tied to our order id', async () => {
  await withFakePaypal([tokenRoute, { path: '/v2/checkout/orders', method: 'POST', status: 201, body: { id: 'PP-ORDER-1' } }], async (calls) => {
    // Same shape insertPendingOrder returns and the checkout route passes in: { id, orderNumber, totalCents }.
    const id = await createPaypalOrder({ id: 1005, orderNumber: 'GL-1005', totalCents: 35200 });
    assert.equal(id, 'PP-ORDER-1');
    const create = calls.find((c) => c.url.endsWith('/v2/checkout/orders'));
    const body = JSON.parse(create.body);
    assert.equal(body.intent, 'CAPTURE');
    assert.deepEqual(body.purchase_units[0].amount, { currency_code: 'USD', value: '352.00' });
    assert.equal(body.purchase_units[0].custom_id, '1005');
    assert.equal(create.headers.Authorization, 'Bearer TOKEN');
    // Unique per call, so a database reset (order ids start over) can never replay an old PayPal order.
    assert.match(create.headers['PayPal-Request-Id'], /^gearloop-create-1005-[0-9a-f-]{36}$/);
  });
});

test('capturePaypalOrder turns a declined card into a 402 with a safe message', async () => {
  const declined = { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'INSTRUMENT_DECLINED' }], debug_id: 'abc' };
  await withFakePaypal([tokenRoute, { path: '/capture', method: 'POST', status: 422, body: declined }], async () => {
    await assert.rejects(capturePaypalOrder('PP-ORDER-1'), (err) => err.status === 402 && !/TOKEN|secret/i.test(err.message));
  });
});

test('capturePaypalOrder reads the finished order when it was already captured', async () => {
  const already = { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] };
  await withFakePaypal([
    tokenRoute,
    { path: '/PP-ORDER-1/capture', method: 'POST', status: 422, body: already },
    { path: '/v2/checkout/orders/PP-ORDER-1', method: 'GET', body: paypalOrder() },
  ], async () => {
    assert.equal((await capturePaypalOrder('PP-ORDER-1')).status, 'COMPLETED');
  });
});

test('other PayPal failures become a generic 502', async () => {
  await withFakePaypal([tokenRoute, { path: '/PP-ORDER-1/capture', method: 'POST', status: 500, body: { name: 'INTERNAL_SERVER_ERROR' } }], async () => {
    await assert.rejects(capturePaypalOrder('PP-ORDER-1'), (err) => err.status === 502);
  });
});
