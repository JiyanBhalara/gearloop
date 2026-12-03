import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import pool from '../db.js';
import { httpError } from '../helpers.js';
import { isUuid } from '../auth.js';
import { findPaidOrderByToken } from '../orders.js';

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
  res.json(order);
});

export default router;
