import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import pool from '../db.js';
import { httpError } from '../helpers.js';
import { adminKeyMatches, adminKeyIsStrongEnough } from '../auth.js';
import { listOrders, markReturned } from '../orders.js';

// Mounted at /api/admin. Everything here needs the x-admin-key header to equal the ADMIN_KEY environment variable.
const router = Router();

// Slows down anyone guessing keys. Per server instance, so on Vercel it is a best-effort brake.
router.use(rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' }),
}));

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // With no usable ADMIN_KEY, nobody gets in (the page can't be left open by forgetting the variable).
  if (!process.env.ADMIN_KEY) throw httpError(503, 'Admin is not set up on this server');
  if (!adminKeyIsStrongEnough(process.env.ADMIN_KEY)) throw httpError(503, 'ADMIN_KEY must be at least 16 characters');
  if (!adminKeyMatches(req.get('x-admin-key'), process.env.ADMIN_KEY)) throw httpError(401, 'Wrong admin key');
  next();
});

// GET /api/admin/orders
router.get('/orders', async (req, res) => {
  res.json(await listOrders(pool));
});

// POST /api/admin/orders/GL-1001/returned -> the rental came back; starts the customer's 14-day credit window.
router.post('/orders/:orderNumber/returned', async (req, res) => {
  res.json(await markReturned(pool, req.params.orderNumber));
});

export default router;
