import { httpError, optionLabel } from './helpers.js';
import { isValidPickupSlot } from './pickup.js';

// Order logic that doesn't depend on Express. Functions that touch the database take `db`
// (the pool, or a client inside a transaction) so they can be tested and reused.

const MAX_LINES = 20;
const MAX_QTY = 5;
const MAX_EMAIL_LENGTH = 254;
const MAX_DB_INT = 2_147_483_647;

// Checks the request body and returns clean values, or throws a 400.
export function validateOrder(body, now = new Date()) {
  // Only real strings count: String({}) would turn an object into the text "[object Object]".
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const items = Array.isArray(body.items) ? body.items : [];
  const pickupAt = new Date(typeof body.pickupAt === 'string' ? body.pickupAt : NaN);

  if (!name || name.length > 100) throw httpError(400, 'Name is required');
  if (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw httpError(400, 'A valid email is required');
  }
  if (Number.isNaN(pickupAt.getTime()) || !isValidPickupSlot(pickupAt, now)) {
    throw httpError(400, 'Choose an available pickup time (closed Sundays)');
  }
  if (items.length === 0 || items.length > MAX_LINES) throw httpError(400, `Cart must have 1–${MAX_LINES} items`);
  for (const it of items) {
    // Ids are 32-bit integers in the database; a huge number would make the query fail with a 500.
    if (!Number.isInteger(it?.optionId) || it.optionId < 1 || it.optionId > MAX_DB_INT) throw httpError(400, 'Invalid optionId');
    if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > MAX_QTY) {
      throw httpError(400, `Quantity must be 1–${MAX_QTY}`);
    }
  }
  if (new Set(items.map((it) => it.optionId)).size !== items.length) throw httpError(400, 'Duplicate items in cart');

  return { name, email, pickupAt, items: items.map(({ optionId, quantity }) => ({ optionId, quantity })) };
}

// Saves a `pending` order and its items. Call inside BEGIN/COMMIT on one client.
// Prices come from the database, never from the browser, so an edited cart can't change what's charged.
export async function insertPendingOrder(db, { name, email, pickupAt, items }) {
  const { rows: options } = await db.query(
    `SELECT o.id, o.kind, o.rental_days AS "rentalDays", o.condition,
            o.price_cents AS "priceCents", p.name AS "productName"
       FROM product_options o JOIN products p ON p.id = o.product_id
      WHERE o.id = ANY($1)`,
    [items.map((it) => it.optionId)]
  );
  const byId = new Map(options.map((o) => [o.id, o]));
  if (items.some((it) => !byId.has(it.optionId))) throw httpError(400, 'Cart has an unknown item');

  const totalCents = items.reduce((sum, it) => sum + byId.get(it.optionId).priceCents * it.quantity, 0);

  const { rows: [order] } = await db.query(
    `INSERT INTO orders (customer_name, email, pickup_at, total_cents)
     VALUES ($1, $2, $3, $4) RETURNING id, order_number AS "orderNumber"`,
    [name, email, pickupAt, totalCents]
  );
  for (const it of items) {
    const o = byId.get(it.optionId);
    await db.query(
      `INSERT INTO order_items (order_id, option_id, product_name, option_label, unit_price_cents, quantity)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [order.id, o.id, o.productName, optionLabel(o), o.priceCents, it.quantity]
    );
  }
  return { id: order.id, orderNumber: order.orderNumber, totalCents };
}

const ORDER_COLUMNS = `id, order_number AS "orderNumber", public_token AS "publicToken",
                       total_cents AS "totalCents", status`;

export async function findOrderByPaypalId(db, paypalOrderId) {
  const { rows } = await db.query(`SELECT ${ORDER_COLUMNS} FROM orders WHERE paypal_order_id = $1`, [paypalOrderId]);
  return rows[0];
}

export const attachPaypalOrder = (db, orderId, paypalOrderId) =>
  db.query('UPDATE orders SET paypal_order_id = $1 WHERE id = $2', [paypalOrderId, orderId]);

// Removes a pending order that never got a PayPal order (items go with it through ON DELETE CASCADE).
export const deletePendingOrder = (db, orderId) =>
  db.query("DELETE FROM orders WHERE id = $1 AND status = 'pending'", [orderId]);

// Removes pending orders that never got a PayPal order (for example the server stopped between saving the order
// and creating the PayPal one). Orders that DO have a PayPal id are left alone, because the buyer may have paid
// and only the confirmation was lost; those need a human look (the admin page shows them as pending).
export const deleteStaleOrphans = (db) =>
  db.query("DELETE FROM orders WHERE status = 'pending' AND paypal_order_id IS NULL AND created_at < now() - interval '1 hour'");

// Each order's items as one JSON array. kind and rental_days come from product_options (the order copies only the label).
const ITEMS_JSON = `COALESCE((
  SELECT json_agg(json_build_object(
           'productName', i.product_name, 'optionLabel', i.option_label, 'kind', po.kind,
           'rentalDays', po.rental_days, 'unitPriceCents', i.unit_price_cents, 'quantity', i.quantity
         ) ORDER BY i.id)
    FROM order_items i JOIN product_options po ON po.id = i.option_id
   WHERE i.order_id = o.id), '[]'::json) AS items`;

// The customer's confirmation. Only PAID orders are returned, so a link for an unpaid order looks like any wrong link.
export async function findPaidOrderByToken(db, token) {
  const { rows } = await db.query(
    `SELECT o.order_number AS "orderNumber", o.customer_name AS "customerName", o.email,
            o.pickup_at AS "pickupAt", o.total_cents AS "totalCents", o.status,
            o.paypal_capture_id AS "paypalCaptureId", o.paid_at AS "paidAt", ${ITEMS_JSON}
       FROM orders o WHERE o.public_token = $1 AND o.status = 'paid'`,
    [token]
  );
  return rows[0];
}

// Staff view: every order, newest first, including pending ones (a buyer who paid but never got confirmed shows up here).
export async function listOrders(db, limit = 200) {
  const { rows } = await db.query(
    `SELECT o.order_number AS "orderNumber", o.status, o.customer_name AS "customerName", o.email,
            o.pickup_at AS "pickupAt", o.created_at AS "createdAt", o.paid_at AS "paidAt",
            o.total_cents AS "totalCents", o.paypal_order_id AS "paypalOrderId",
            o.paypal_capture_id AS "paypalCaptureId", ${ITEMS_JSON}
       FROM orders o ORDER BY o.id DESC LIMIT $1`,
    [limit]
  );
  return rows;
}

// pending -> paid. The status check makes this safe if two capture requests arrive together:
// only the first one changes the row; the second gets no row back and re-reads the finished order.
export async function markPaid(db, orderId, captureId) {
  const { rows } = await db.query(
    `UPDATE orders SET status = 'paid', paypal_capture_id = $1, paid_at = now()
      WHERE id = $2 AND status = 'pending' RETURNING ${ORDER_COLUMNS}`,
    [captureId, orderId]
  );
  if (rows[0]) return rows[0];
  const { rows: [existing] } = await db.query(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [orderId]);
  return existing;
}
