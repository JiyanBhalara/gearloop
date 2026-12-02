import { Router } from 'express';
import pool from '../db.js';
import { httpError, optionLabel } from '../helpers.js';

const router = Router();

const ACTIVITIES = ['camping', 'hiking'];
const MODES = ['rent', 'buy'];
const CONDITIONS = ['new', 'like_new', 'good', 'fair'];

// Returns products with all their options nested as a JSON array.
// whereSql/params let each route add its own filters.
async function selectProducts(whereSql, params) {
  const { rows } = await pool.query(
    `SELECT p.id, p.slug, p.name, p.activity, p.description,
            json_agg(json_build_object(
              'id', o.id, 'kind', o.kind, 'rentalDays', o.rental_days,
              'condition', o.condition, 'priceCents', o.price_cents)
              -- rent before buy, 3 days before 7, new before used
              ORDER BY o.kind DESC, o.rental_days, o.price_cents DESC) AS options
       FROM products p
       JOIN product_options o ON o.product_id = p.id
      WHERE ${whereSql}
      GROUP BY p.id
      ORDER BY p.name`,
    params
  );
  for (const p of rows) {
    for (const o of p.options) o.label = optionLabel(o);
  }
  return rows;
}

// GET /api/products?q=tent&activity=camping&mode=rent&condition=good&minPrice=10&maxPrice=50
router.get('/', async (req, res) => {
  const { activity, mode, condition, minPrice, maxPrice } = req.query;
  // ?q=a&q=b makes Express give an array, so force a string before trimming.
  const q = req.query.q === undefined ? '' : String(req.query.q).trim();
  const where = ['TRUE'];
  const optionWhere = ['o2.product_id = p.id'];
  const params = [];
  // Adds a value to params and returns its placeholder ($1, $2, ...).
  // User input never goes into the SQL text itself, which prevents SQL injection.
  const param = (value) => `$${params.push(value)}`;

  if (q) {
    const term = param(`%${q}%`);
    where.push(`(p.name ILIKE ${term} OR p.description ILIKE ${term})`);
  }
  if (activity) {
    if (!ACTIVITIES.includes(activity)) throw httpError(400, 'Invalid activity');
    where.push(`p.activity = ${param(activity)}`);
  }

  // Option filters are checked together on the SAME option, e.g. "rent" + "under $20"
  // means one rental option under $20, not any rental plus any cheap option.
  if (mode) {
    if (!MODES.includes(mode)) throw httpError(400, 'Invalid mode');
    optionWhere.push(`o2.kind = ${param(mode)}`);
  }
  if (condition) {
    if (!CONDITIONS.includes(condition)) throw httpError(400, 'Invalid condition');
    optionWhere.push(`o2.condition = ${param(condition)}`);
  }
  // Prices arrive in dollars from the UI; the database stores cents.
  for (const [value, op] of [[minPrice, '>='], [maxPrice, '<=']]) {
    if (value === undefined || value === '') continue;
    const dollars = Number(value);
    if (!Number.isFinite(dollars) || dollars < 0) throw httpError(400, 'Invalid price');
    optionWhere.push(`o2.price_cents ${op} ${param(Math.round(dollars * 100))}`);
  }
  if (optionWhere.length > 1) {
    where.push(`EXISTS (SELECT 1 FROM product_options o2 WHERE ${optionWhere.join(' AND ')})`);
  }

  res.json(await selectProducts(where.join(' AND '), params));
});

// GET /api/products/trailhead-2p-tent
router.get('/:slug', async (req, res) => {
  const [product] = await selectProducts('p.slug = $1', [req.params.slug]);
  if (!product) throw httpError(404, 'Product not found');
  res.json(product);
});

export default router;
