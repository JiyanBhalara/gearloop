import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env (or set it in Vercel) and fill it in.');
}

// pg lets a "sslmode=..." in the URL override the ssl option below, so drop it from the URL
// and set SSL in code instead.
const url = new URL(process.env.DATABASE_URL);
url.searchParams.delete('sslmode');

// One pool per server instance, created once at module scope so Vercel reuses it between requests.
// max: 1 keeps connections low: every instance opens its own pool against Supabase's pooler.
const pool = new pg.Pool({
  connectionString: url.toString(),
  // Supabase's pooler uses a certificate chain Node doesn't trust by default.
  // This encrypts the traffic but doesn't verify the server (fine for a class project).
  ssl: { rejectUnauthorized: false },
  max: 1,
});

// An idle connection dropping shouldn't crash the whole server.
pool.on('error', (err) => console.error('Postgres pool error:', err.message));

export default pool;
