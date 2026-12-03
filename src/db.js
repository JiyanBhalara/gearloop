import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env (or set it in Vercel) and fill it in.');
}

// pg lets a "sslmode=..." in the URL override the ssl option below, so drop it from the URL
// and set SSL in code instead.
let url;
try {
  url = new URL(process.env.DATABASE_URL);
} catch {
  // Don't let the original error through: it contains the whole URL, including the password.
  throw new Error('DATABASE_URL is not a valid URL. If the password has special characters, remove them or URL-encode them.');
}
url.searchParams.delete('sslmode');

// One pool per server instance, created once at module scope so Vercel reuses it between requests.
// A small max keeps connections low: every instance opens its own pool against Supabase's pooler. It is 3, not 1,
// because a payment capture holds one connection while it waits for PayPal, and other requests must not queue behind it.
const pool = new pg.Pool({
  connectionString: url.toString(),
  // Supabase's pooler uses a certificate chain Node doesn't trust by default.
  // This encrypts the traffic but doesn't verify the server (fine for a class project).
  ssl: { rejectUnauthorized: false },
  max: 3,
  connectionTimeoutMillis: 10_000, // fail with an error instead of waiting forever for a free connection
});

// An idle connection dropping shouldn't crash the whole server.
pool.on('error', (err) => console.error('Postgres pool error:', err.message));

export default pool;
