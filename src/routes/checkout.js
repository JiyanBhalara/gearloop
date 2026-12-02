import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import pool from '../db.js';
import { httpError } from '../helpers.js';
import { getPickupSlots } from '../pickup.js';
import {
  validateOrder, insertPendingOrder, findOrderByPaypalId, attachPaypalOrder, deletePendingOrder, deleteStaleOrphans, markPaid,
} from '../orders.js';
import {
  assertPaypalConfigured, paypalSettings, paypalEnvironment, createPaypalOrder, capturePaypalOrder, verifyCapture,
} from '../paypal.js';

// Mounted at /api. Flow: create (pending order + PayPal order) -> buyer approves in PayPal -> capture (verify, mark paid).
const router = Router();

const PAYPAL_ORDER_ID = /^[A-Za-z0-9_-]{5,64}$/;

// Every create call writes to the database and calls PayPal, so cap how often one visitor can do it.
// The counter lives in each server instance's memory, so on Vercel this is a best-effort brake, not a hard limit.
router.use('/checkout', rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' }),
}));

// GET /api/config: only public values. The client ID is meant for the browser; the secret never leaves the server.
router.get('/config', (req, res) => {
  const { clientId } = paypalSettings();
  res.json({ paypalClientId: clientId || null, paypalEnvironment: paypalEnvironment() });
});

// GET /api/pickup-slots: the only times the server will accept, as ISO timestamps.
router.get('/pickup-slots', (req, res) => {
  res.json(getPickupSlots().map((slot) => slot.toISOString()));
});

// Saves the pending order in one transaction. BEGIN/COMMIT must run on one connection, hence the dedicated client.
async function savePendingOrder(order) {
  const client = await pool.connect();
  let rollbackFailed = false;
  try {
    await client.query('BEGIN');
    const created = await insertPendingOrder(client, order);
    await client.query('COMMIT');
    return created;
  } catch (err) {
    // Undo the order row if any item insert failed. If even ROLLBACK fails (dead connection), keep the
    // original error and tell the pool to throw this connection away.
    await client.query('ROLLBACK').catch(() => { rollbackFailed = true; });
    throw err;
  } finally {
    client.release(rollbackFailed);
  }
}

// POST /api/checkout/create
// Body: { name, email, pickupAt, items: [{ optionId, quantity }] } -> { paypalOrderId, orderNumber, totalCents }
router.post('/checkout/create', async (req, res) => {
  assertPaypalConfigured();
  const order = validateOrder(req.body || {});

  // Housekeeping on the way in; a failure here must not stop a customer from paying.
  await deleteStaleOrphans(pool).catch((e) => console.error('Stale order sweep failed:', e.message));

  const created = await savePendingOrder(order);

  // The PayPal call stays outside the transaction so a slow network doesn't hold a database connection.
  let paypalOrderId;
  try {
    paypalOrderId = await createPaypalOrder(created);
    await attachPaypalOrder(pool, created.id, paypalOrderId);
  } catch (err) {
    // Nothing was charged, so don't leave a dead order behind. A failed cleanup must not hide the real error.
    await deletePendingOrder(pool, created.id).catch((e) => console.error('Could not remove pending order:', e.message));
    throw err;
  }
  res.status(201).json({ paypalOrderId, orderNumber: created.orderNumber, totalCents: created.totalCents });
});

// POST /api/checkout/capture
// Body: { paypalOrderId } -> { orderNumber, publicToken }
router.post('/checkout/capture', async (req, res) => {
  assertPaypalConfigured();
  const paypalOrderId = String(req.body?.paypalOrderId ?? '');
  if (!PAYPAL_ORDER_ID.test(paypalOrderId)) throw httpError(400, 'Invalid PayPal order');

  const order = await findOrderByPaypalId(pool, paypalOrderId);
  if (!order) throw httpError(404, 'Order not found');

  // Already paid (the buyer double-clicked or retried): return the same result instead of capturing twice.
  if (order.status === 'paid') return res.json({ orderNumber: order.orderNumber, publicToken: order.publicToken });

  const paypalOrder = await capturePaypalOrder(paypalOrderId);
  const capture = verifyCapture(paypalOrder, order); // status COMPLETED, our order, exact amount
  const paid = await markPaid(pool, order.id, capture.id);
  res.json({ orderNumber: paid.orderNumber, publicToken: paid.publicToken });
});

export default router;
