import express from 'express';
import pool from './db.js';
import productsRouter from './routes/products.js';
import checkoutRouter from './routes/checkout.js';
import ordersRouter from './routes/orders.js';
import adminRouter from './routes/admin.js';
import meRouter from './routes/me.js';
import { redactTokens } from './auth.js';

const app = express();

// On Vercel the visitor's address arrives in X-Forwarded-For through one proxy; the rate limiter needs it.
if (process.env.VERCEL) app.set('trust proxy', 1);

// Logs one line per request. Registered before express.json() so broken JSON gets logged too.
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => console.log(`${req.method} ${redactTokens(req.originalUrl)} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});

app.use(express.json()); // parses JSON request bodies into req.body

// Health check: proves the server is up AND can reach the database.
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Health check failed:', err.message);
    res.status(503).json({ status: 'error', database: 'unreachable' });
  }
});

app.use('/api/products', productsRouter);
app.use('/api', checkoutRouter); // /api/config, /api/pickup-slots, /api/checkout/*
app.use('/api/orders', ordersRouter); // /api/orders/by-token/:token
app.use('/api/admin', adminRouter); // /api/admin/orders (needs x-admin-key)
app.use('/api/me', meRouter); // /api/me/orders (needs a login token)

// Vercel serves public/ from its CDN (express.static is ignored there), so only serve it locally.
// Must come before the 404 handler below.
if (!process.env.VERCEL) app.use(express.static('public'));

// On Vercel with the Express preset, "/" reaches this function instead of public/index.html
// (other files in public/ are still served by the CDN), so send visitors to the static page.
app.get('/', (req, res) => res.redirect('/index.html'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Express 5 sends errors thrown in async routes here automatically.
// Known errors (httpError) keep their status; anything else is a 500 with no internal details exposed.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});

// Vercel runs the exported app itself; locally nothing does, so listen on a port.
if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`GearLoop listening on http://localhost:${port}`));
}

export default app;
