import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import pool from '../db.js';
import { requireUser } from '../users.js';
import { listOrdersForUser } from '../orders.js';

// Mounted at /api/me. Everything here needs a valid login token (Authorization: Bearer ...).
const router = Router();

router.use(rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' }),
}));

// GET /api/me/orders -> { user: { email, name }, orders: [...] } for the logged-in customer only.
router.get('/orders', async (req, res) => {
  res.set('Cache-Control', 'no-store'); // personal data
  const user = await requireUser(req);
  res.json({ user: { email: user.email, name: user.name }, orders: await listOrdersForUser(pool, user.id) });
});

export default router;
