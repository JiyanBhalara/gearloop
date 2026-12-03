import { httpError, optionLabel } from './helpers.js';
import { isValidPickupSlot } from './pickup.js';
import { isUuid } from './auth.js';
import { creditFor, creditExpiresAt, isCreditActive, priceOrder, CREDIT_WINDOW_DAYS } from './pricing.js';

// Order logic that doesn't depend on Express. Functions that touch the database take `db`
// (the pool, or a client inside a transaction) so they can be tested and reused.

const MAX_LINES = 20;
const MAX_QTY = 5;
const MAX_EMAIL_LENGTH = 254;
const MAX_DB_INT = 2_147_483_647;

// A cart item may carry proof of a returned rental: the private token of the rental order and the rental line's id.
// Only that proof is kept. The amount is never taken from the browser; the server works it out.
function parseCredit(raw) {
  if (raw === undefined) return undefined;
  const valid = raw && typeof raw === 'object' && isUuid(raw.token)
    && Number.isInteger(raw.itemId) && raw.itemId >= 1 && raw.itemId <= MAX_DB_INT;
  if (!valid) throw httpError(400, 'Invalid rental credit');
  return { token: raw.token, itemId: raw.itemId };
}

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

  const cleaned = items.map(({ optionId, quantity, credit }) => {
    const proof = parseCredit(credit);
    return proof ? { optionId, quantity, credit: proof } : { optionId, quantity };
  });
  const creditIds = cleaned.filter((it) => it.credit).map((it) => it.credit.itemId);
  if (new Set(creditIds).size !== creditIds.length) throw httpError(400, 'A rental credit can only be used once');

  const damageProtection = body.damageProtection ?? false;
  if (typeof damageProtection !== 'boolean') throw httpError(400, 'Invalid damage protection choice');

  return { name, email, pickupAt, items: cleaned, damageProtection };
}

// Checks each rental credit in the cart and returns the rental lines they come from, keyed by the purchase's option id.
// The credit is proven with the private token of the rental order, so knowing someone's email or order number is not enough.
async function claimCredits(db, items, byId, now) {
  const sources = new Map();
  for (const it of items) {
    if (!it.credit) continue;
    const option = byId.get(it.optionId);
    if (option.kind !== 'buy') throw httpError(400, 'A rental credit only applies to buying an item');

    // FOR UPDATE: two checkouts using the same credit at once take turns. "Used" means a PAID order already took it.
    const { rows: [source] } = await db.query(
      `SELECT i.id, i.unit_price_cents AS "unitPriceCents", i.quantity,
              po.product_id AS "productId", o.returned_at AS "returnedAt"
         FROM order_items i
         JOIN orders o ON o.id = i.order_id
         JOIN product_options po ON po.id = i.option_id
        WHERE i.id = $1 AND o.public_token = $2 AND o.status = 'paid' AND po.kind = 'rent'
          AND NOT EXISTS (SELECT 1 FROM order_items u JOIN orders uo ON uo.id = u.order_id
                           WHERE u.credit_source_item_id = i.id AND uo.status = 'paid')
          FOR UPDATE OF i`,
      [it.credit.itemId, it.credit.token]
    );
    // One message for "wrong token", "no such item" and "already used", so the answer reveals nothing about other orders.
    if (!source) throw httpError(400, "That rental credit isn't available. It may already be used.");
    if (source.productId !== option.productId) throw httpError(400, 'That rental credit is for a different item');
    if (source.returnedAt == null) throw httpError(400, 'That rental has not been returned yet');
    if (!isCreditActive(source.returnedAt, now)) throw httpError(400, `That rental credit has expired (it lasts ${CREDIT_WINDOW_DAYS} days)`);

    // Proven to be the owner. An earlier UNPAID attempt that holds this credit (for example a closed PayPal window)
    // is dropped so the buyer can try again; it can never be captured because it no longer exists.
    await db.query(
      `DELETE FROM orders WHERE status = 'pending'
         AND id IN (SELECT order_id FROM order_items WHERE credit_source_item_id = $1)`,
      [it.credit.itemId]
    );
    sources.set(it.optionId, source);
  }
  return sources;
}

// Saves a `pending` order and its items. Call inside BEGIN/COMMIT on one client.
// Prices and credits come from the database, never from the browser, so an edited cart can't change what's charged.
export async function insertPendingOrder(db, { name, email, pickupAt, items, damageProtection = false, userId = null }, now = new Date()) {
  const { rows: options } = await db.query(
    `SELECT o.id, o.product_id AS "productId", o.kind, o.rental_days AS "rentalDays", o.condition,
            o.price_cents AS "priceCents", p.name AS "productName"
       FROM product_options o JOIN products p ON p.id = o.product_id
      WHERE o.id = ANY($1)`,
    [items.map((it) => it.optionId)]
  );
  const byId = new Map(options.map((o) => [o.id, o]));
  if (items.some((it) => !byId.has(it.optionId))) throw httpError(400, 'Cart has an unknown item');

  const sources = await claimCredits(db, items, byId, now);
  const lines = items.map((it) => {
    const o = byId.get(it.optionId);
    const source = sources.get(it.optionId);
    const creditCents = source ? creditFor(source, { unitPriceCents: o.priceCents, quantity: it.quantity }) : 0;
    return { it, o, source, kind: o.kind, unitPriceCents: o.priceCents, quantity: it.quantity, creditCents };
  });
  const { totalCents, protectionCents } = priceOrder(lines, damageProtection);
  if (totalCents <= 0) throw httpError(400, 'The order total must be more than $0');

  const { rows: [order] } = await db.query(
    `INSERT INTO orders (customer_name, email, pickup_at, total_cents, damage_protection_cents, user_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, order_number AS "orderNumber"`,
    [name, email, pickupAt, totalCents, protectionCents, userId]
  );
  for (const { o, it, source, creditCents } of lines) {
    await db.query(
      `INSERT INTO order_items (order_id, option_id, product_name, option_label, unit_price_cents, quantity,
                                credit_cents, credit_source_item_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [order.id, o.id, o.productName, optionLabel(o), o.priceCents, it.quantity, creditCents, source?.id ?? null]
    );
  }
  return { id: order.id, orderNumber: order.orderNumber, totalCents };
}

const ORDER_COLUMNS = `id, order_number AS "orderNumber", public_token AS "publicToken",
                       total_cents AS "totalCents", status`;

// With { lock: true } (inside a transaction) the row is locked until COMMIT, so a capture and a new checkout that
// would replace this pending order can't run at the same moment.
export async function findOrderByPaypalId(db, paypalOrderId, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT ${ORDER_COLUMNS} FROM orders WHERE paypal_order_id = $1${lock ? ' FOR UPDATE' : ''}`, [paypalOrderId]
  );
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
           'rentalDays', po.rental_days, 'unitPriceCents', i.unit_price_cents, 'quantity', i.quantity,
           'creditCents', i.credit_cents
         ) ORDER BY i.id)
    FROM order_items i JOIN product_options po ON po.id = i.option_id
   WHERE i.order_id = o.id), '[]'::json) AS items`;

// The customer's confirmation. Only PAID orders are returned, so a link for an unpaid order looks like any wrong link.
export async function findPaidOrderByToken(db, token) {
  const { rows } = await db.query(
    `SELECT o.order_number AS "orderNumber", o.customer_name AS "customerName", o.email,
            o.pickup_at AS "pickupAt", o.total_cents AS "totalCents", o.status,
            o.paypal_capture_id AS "paypalCaptureId", o.paid_at AS "paidAt",
            o.damage_protection_cents AS "damageProtectionCents", o.returned_at AS "returnedAt", ${ITEMS_JSON}
       FROM orders o WHERE o.public_token = $1 AND o.status = 'paid'`,
    [token]
  );
  return rows[0];
}

// "My orders": a logged-in customer's paid orders with everything the order page shows. The private token comes
// back too, because these are their own orders and it opens the pickup pass and the rent-to-own credit.
export async function listOrdersForUser(db, userId, limit = 100) {
  const { rows } = await db.query(
    `SELECT o.order_number AS "orderNumber", o.public_token AS "publicToken", o.status,
            o.pickup_at AS "pickupAt", o.paid_at AS "paidAt", o.total_cents AS "totalCents",
            o.damage_protection_cents AS "damageProtectionCents", o.returned_at AS "returnedAt", ${ITEMS_JSON}
       FROM orders o WHERE o.user_id = $1 AND o.status = 'paid' ORDER BY o.id DESC LIMIT $2`,
    [userId, limit]
  );
  return rows;
}

// Staff view: every order, newest first, including pending ones (a buyer who paid but never got confirmed shows up here).
export async function listOrders(db, limit = 200) {
  const { rows } = await db.query(
    `SELECT o.order_number AS "orderNumber", o.status, o.customer_name AS "customerName", o.email,
            o.pickup_at AS "pickupAt", o.created_at AS "createdAt", o.paid_at AS "paidAt",
            o.total_cents AS "totalCents", o.paypal_order_id AS "paypalOrderId",
            o.paypal_capture_id AS "paypalCaptureId", o.damage_protection_cents AS "damageProtectionCents",
            o.returned_at AS "returnedAt", ${ITEMS_JSON}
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

// Staff action: the rented gear came back. This starts the customer's 14-day rent-to-own credit window.
// Only a paid order that contains a rental, and only once.
export async function markReturned(db, orderNumber) {
  if (typeof orderNumber !== 'string' || !/^GL-\d{4,9}$/.test(orderNumber)) throw httpError(404, 'Order not found');
  const { rows: [done] } = await db.query(
    `UPDATE orders o SET returned_at = now()
      WHERE o.order_number = $1 AND o.status = 'paid' AND o.returned_at IS NULL
        AND EXISTS (SELECT 1 FROM order_items i JOIN product_options po ON po.id = i.option_id
                     WHERE i.order_id = o.id AND po.kind = 'rent')
      RETURNING o.order_number AS "orderNumber", o.returned_at AS "returnedAt"`,
    [orderNumber]
  );
  if (done) return done;

  // Nothing changed: work out why, so staff get a clear message.
  const { rows: [order] } = await db.query(
    `SELECT o.status, o.returned_at AS "returnedAt",
            EXISTS (SELECT 1 FROM order_items i JOIN product_options po ON po.id = i.option_id
                     WHERE i.order_id = o.id AND po.kind = 'rent') AS "hasRentals"
       FROM orders o WHERE o.order_number = $1`,
    [orderNumber]
  );
  if (!order) throw httpError(404, 'Order not found');
  if (order.status !== 'paid') throw httpError(409, 'That order is not paid yet');
  if (order.returnedAt) throw httpError(409, 'That order was already marked returned');
  throw httpError(409, 'That order has no rental items');
}

// Rental lines on this order that can still become credit: returned, inside the 14 days, not already used.
// Each comes with the ways to buy the same product, so the order page can offer "Buy with credit".
export async function findRentalCredits(db, token, now = new Date()) {
  const { rows } = await db.query(
    `SELECT i.id AS "itemId", i.product_name AS "productName", p.slug, po.product_id AS "productId",
            i.unit_price_cents * i.quantity AS "rentalCents", o.returned_at AS "returnedAt"
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       JOIN product_options po ON po.id = i.option_id
       JOIN products p ON p.id = po.product_id
      WHERE o.public_token = $1 AND o.status = 'paid' AND o.returned_at IS NOT NULL AND po.kind = 'rent'
        AND NOT EXISTS (SELECT 1 FROM order_items u JOIN orders uo ON uo.id = u.order_id
                         WHERE u.credit_source_item_id = i.id AND uo.status = 'paid')
      ORDER BY i.id`,
    [token]
  );
  const active = rows.filter((r) => isCreditActive(r.returnedAt, now));
  if (active.length === 0) return [];

  const { rows: options } = await db.query(
    `SELECT id, product_id AS "productId", kind, rental_days AS "rentalDays", condition, price_cents AS "priceCents"
       FROM product_options WHERE kind = 'buy' AND product_id = ANY($1) ORDER BY price_cents DESC, id`,
    [[...new Set(active.map((r) => r.productId))]]
  );
  return active.map((r) => ({
    itemId: r.itemId,
    productName: r.productName,
    slug: r.slug,
    creditCents: r.rentalCents,
    expiresAt: creditExpiresAt(r.returnedAt),
    buyOptions: options
      .filter((o) => o.productId === r.productId)
      .map((o) => ({ id: o.id, kind: 'buy', label: optionLabel(o), priceCents: o.priceCents })),
  }));
}

// Captures the PayPal payment and records it, all in one transaction that holds a lock on the order row. A second tab
// that starts a new checkout with the same rental credit would delete this pending order, so it waits until the
// payment is recorded. `capture` and `verify` are the PayPal functions, passed in so this can be tested without PayPal.
export async function captureAndMarkPaid(pool, paypalOrderId, { capture, verify }) {
  const client = await pool.connect();
  let rollbackFailed = false;
  try {
    await client.query('BEGIN');
    const order = await findOrderByPaypalId(client, paypalOrderId, { lock: true });
    if (!order) throw httpError(404, 'Order not found');
    // Already paid (the buyer double-clicked or retried): return the same result instead of capturing twice.
    if (order.status === 'paid') {
      await client.query('COMMIT');
      return order;
    }
    const paypalOrder = await capture(paypalOrderId);
    const { id: captureId } = verify(paypalOrder, order); // status COMPLETED, our order, exact amount
    const paid = await markPaid(client, order.id, captureId);
    // Not expected while the row is locked. If it ever happens PayPal has the money, so log the ids for a human.
    if (!paid) {
      console.error(`Captured PayPal order ${paypalOrderId} but our order ${order.orderNumber} could not be updated`);
      throw httpError(500, 'Payment was taken but the order could not be saved');
    }
    await client.query('COMMIT');
    return paid;
  } catch (err) {
    // If even ROLLBACK fails (dead connection), keep the original error and discard this connection.
    await client.query('ROLLBACK').catch(() => { rollbackFailed = true; });
    throw err;
  } finally {
    client.release(rollbackFailed);
  }
}
