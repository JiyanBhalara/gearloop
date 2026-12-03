import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import pool from '../db.js';
import { httpError } from '../helpers.js';
import { isUuid } from '../auth.js';
import { findPaidOrderByToken, findRentalCredits } from '../orders.js';
import { orderQrSvg } from '../qr.js';

const HOST_NAME = /^[a-z0-9.-]{1,100}(:\d{1,5})?$/i;

// Mounted at /api/orders. There is deliberately no lookup by order number: GL-1001, GL-1002... can be guessed.
const router = Router();

// A UUID can't be guessed, but this still stops someone hammering the endpoint.
// The counter is per server instance (see checkout.js), so on Vercel it is a best-effort brake.
router.use(rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' }),
}));

// GET /api/orders/by-token/:token -> the customer's paid order, or 404.
router.get('/by-token/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store'); // personal data: don't let a browser or proxy keep a copy
  if (!isUuid(req.params.token)) throw httpError(404, 'Order not found');
  const order = await findPaidOrderByToken(pool, req.params.token);
  if (!order) throw httpError(404, 'Order not found');
  // Credits are looked up on their own so a failure there can't hide the order itself.
  res.json({ ...order, credits: await findRentalCredits(pool, req.params.token) });
});

// GET /api/orders/by-token/:token/qr.svg -> the pickup pass: a QR code that opens this order page.
// Only the holder of the private token can get it, and only for a paid order.
router.get('/by-token/:token/qr.svg', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!isUuid(req.params.token)) throw httpError(404, 'Order not found');
  if (!await findPaidOrderByToken(pool, req.params.token)) throw httpError(404, 'Order not found');
  const host = req.get('host') ?? '';
  if (!HOST_NAME.test(host)) throw httpError(400, 'Bad host header'); // the link is built from it
  const link = `${req.protocol}://${host}/order.html?t=${req.params.token}`;
  res.set('X-Content-Type-Options', 'nosniff').type('image/svg+xml').send(orderQrSvg(link));
});

export default router;
