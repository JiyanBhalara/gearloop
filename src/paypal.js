import { randomUUID } from 'node:crypto';
import { httpError } from './helpers.js';

// PayPal Orders v2 over Node's built-in fetch (no extra package). The secret never leaves the server.
const SANDBOX_API = 'https://api-m.sandbox.paypal.com';
const REQUEST_TIMEOUT_MS = 15_000;

export function paypalSettings() {
  return {
    clientId: process.env.PAYPAL_CLIENT_ID,
    clientSecret: process.env.PAYPAL_CLIENT_SECRET,
    apiBase: process.env.PAYPAL_API_BASE || SANDBOX_API,
  };
}

// 'sandbox' or 'live'. The browser needs it because v6 loads a different script for each.
export const paypalEnvironment = () => (paypalSettings().apiBase.includes('sandbox') ? 'sandbox' : 'live');

// Call before touching the database, so a missing key doesn't leave orphan pending orders.
export function assertPaypalConfigured() {
  const { clientId, clientSecret } = paypalSettings();
  if (!clientId || !clientSecret) throw httpError(503, 'Payments are not set up yet');
}

// ---------- money ----------

// Orders store whole cents; PayPal wants a decimal string. Cents are integers, so this is exact.
export const centsToUsd = (cents) => (cents / 100).toFixed(2);

// Strict parse of "352.00" -> 35200 (no floating point). Returns NaN for anything else.
export function usdToCents(value) {
  const match = /^(\d+)\.(\d{2})$/.exec(String(value));
  return match ? Number(match[1]) * 100 + Number(match[2]) : NaN;
}

// ---------- API calls ----------

class PaypalError extends Error {
  constructor(status, issue, debugId) {
    super(`PayPal request failed (${status} ${issue})`);
    this.paypalStatus = status;
    this.issue = issue; // e.g. INSTRUMENT_DECLINED, ORDER_ALREADY_CAPTURED
    this.debugId = debugId;
  }
}

let cachedToken = null; // { value, expiresAt }: tokens last about 9 hours, so reuse them

async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const { clientId, clientSecret, apiBase } = paypalSettings();
  const res = await fetch(`${apiBase}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new PaypalError(res.status, data.error || 'AUTH_FAILED', data.debug_id);
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cachedToken.value;
}

// requestId makes a retry of the same call return the first result instead of acting twice.
async function paypalRequest(path, { method = 'GET', body, requestId } = {}) {
  const { apiBase } = paypalSettings();
  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await getAccessToken()}`,
      'Content-Type': 'application/json',
      ...(requestId && { 'PayPal-Request-Id': requestId }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new PaypalError(res.status, data.details?.[0]?.issue || data.name || 'UNKNOWN', data.debug_id);
  return data;
}

// Turns PayPal failures into errors safe to show. Details go to the server log only (never the token or secret).
function translateError(err) {
  if (!(err instanceof PaypalError)) throw err; // our own errors and network failures pass through unchanged
  console.error(`PayPal error: status=${err.paypalStatus} issue=${err.issue} debug_id=${err.debugId}`);
  if (err.issue === 'INSTRUMENT_DECLINED' || err.issue === 'PAYER_ACTION_REQUIRED') {
    throw httpError(402, 'PayPal could not complete this payment. Please try another payment method.');
  }
  throw httpError(502, 'The payment service had a problem. Please try again.');
}

// Creates the PayPal order for exactly our server-computed total. custom_id lets us match it back to our order.
export async function createPaypalOrder({ id: orderId, totalCents, orderNumber }) {
  // A missing id once turned into the text "undefined" in custom_id, so fail loudly instead.
  if (!Number.isInteger(orderId)) throw new Error('createPaypalOrder needs the saved order id');
  try {
    const order = await paypalRequest('/v2/checkout/orders', {
      method: 'POST',
      requestId: `gearloop-create-${orderId}-${randomUUID()}`, // unique, so reused order ids can't replay an old order
      body: {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: orderNumber,
          custom_id: String(orderId),
          description: `GearLoop order ${orderNumber}`,
          amount: { currency_code: 'USD', value: centsToUsd(totalCents) },
        }],
        // Pickup in person: don't ask the buyer for a shipping address, and show "Pay Now".
        payment_source: { paypal: { experience_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', brand_name: 'GearLoop' } } },
      },
    });
    return order.id;
  } catch (err) {
    return translateError(err);
  }
}

export async function capturePaypalOrder(paypalOrderId) {
  try {
    return await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: 'POST',
      requestId: `gearloop-capture-${paypalOrderId}`,
    });
  } catch (err) {
    // A repeated capture (double click, retry): read the finished order instead of failing.
    if (err instanceof PaypalError && err.issue === 'ORDER_ALREADY_CAPTURED') {
      try {
        return await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`);
      } catch (inner) {
        return translateError(inner);
      }
    }
    return translateError(err);
  }
}

// Confirms that PayPal really took the right money for THIS order. Returns the capture, or throws.
export function verifyCapture(paypalOrder, order) {
  const unit = paypalOrder?.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  if (!capture) throw httpError(402, 'Payment was not completed');
  // custom_id ties the PayPal order to ours. PayPal can echo it on the purchase unit or on the capture,
  // so check whichever is present (the order was also found through the PayPal id we stored ourselves).
  const customIds = [unit.custom_id, capture.custom_id].filter((id) => id !== undefined);
  if (customIds.some((id) => id !== String(order.id))) {
    console.error(`custom_id mismatch for ${order.orderNumber}: expected ${JSON.stringify(String(order.id))}, unit=${JSON.stringify(unit.custom_id)}, capture=${JSON.stringify(capture.custom_id)}`);
    throw httpError(409, 'Payment does not match this order');
  }
  if (paypalOrder.status !== 'COMPLETED' || capture.status !== 'COMPLETED') {
    throw httpError(402, 'Payment is not complete yet');
  }
  if (capture.amount?.currency_code !== 'USD' || usdToCents(capture.amount.value) !== order.totalCents) {
    // Money moved but the amount is wrong: don't mark paid. Log loudly so it can be sorted out by hand.
    console.error(`Capture amount mismatch for order ${order.orderNumber}: expected ${order.totalCents} cents, got ${capture.amount?.value} ${capture.amount?.currency_code}`);
    throw httpError(409, 'Payment amount did not match the order');
  }
  return capture;
}
