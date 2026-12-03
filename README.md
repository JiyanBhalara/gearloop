# GearLoop

**Try it, then buy it.** GearLoop is an outdoor-gear store for camping and hiking. Gear can be rented for 3 or 7 days, bought new, or bought certified used, and the rental fee counts toward buying. Built for IT310 (E-Commerce Technology) at NJIT. Payments run in the **PayPal sandbox**, so no real money moves.

Live site: https://gearloop-commerce.vercel.app

**Teammates:** `TESTING.md` explains in simple steps how to test every feature.

## What it does

| Graded feature | Where to see it |
|---|---|
| Landing page listing products | `/index.html`: 12 products, with filters for activity, kind (rent or buy), condition and price. "Add to cart" opens the product page to choose the rent or buy option |
| Search | The search box on the landing page (matches name and description; filters are kept in the URL) |
| Cart | `/cart.html`: kept in the browser's localStorage, prices re-checked against the API |
| PayPal sandbox payment | `/checkout.html`: name, email, pickup time, optional $5-per-rented-item damage protection, then the PayPal button |
| Accounts | `/signup.html`, `/login.html`, Log out in the header. `/my-orders.html` lists the logged-in customer's paid orders with all their details. Guest checkout still works |
| Rent-to-own | After staff mark a rental returned, its order page offers "buy it" with the rental fee taken off (14 days, one use) |
| Database | Supabase (Postgres): `products`, `product_options`, `orders` (with `user_id` for logged-in customers), `order_items`. Staff view at `/admin.html` |

Other pages: `/product.html?slug=...` (options and the rent-to-own note), `/order.html?t=...` (private order confirmation with a QR pickup pass) and `/policies.html` (the team's nine policies and a quick-reference table).

## Stack

- Plain HTML, CSS and JavaScript (ES modules, no build step) in `public/`
- Node.js and Express 5 in `src/`
- Supabase (Postgres) through the `pg` package, using the transaction pooler, and Supabase Auth for customer logins
- PayPal JS SDK v6 in the browser and the Orders v2 API on the server (sandbox)
- Deployed on Vercel (Express preset; `public/` is served by Vercel's CDN)

## Run it locally

You need Node 26 (see `engines` in `package.json`), a Supabase project and a PayPal developer account.

```powershell
git clone https://github.com/JiyanBhalara/gearloop.git
cd gearloop
npm install
copy .env.example .env     # then fill in .env (see below)
npm run dev                # http://localhost:3000
npm test                   # unit tests (81 should pass)
```

### 1. Database (Supabase)

1. Create a project at supabase.com (we used the US East region).
2. Open **SQL Editor**, paste all of `db/schema.sql` and run it. Then paste `db/seed.sql` and run it (12 products, 40 options).
3. Open **Connect** and copy the **Transaction pooler** connection string (port 6543). Put it in `.env` as `DATABASE_URL`. If the password has special characters, URL-encode them.

Customer logins use Supabase Auth (Authentication > Sign In / Providers > Email). For the class demo, turn **Confirm email** off: the free email sender allows only a few emails per hour, so a confirmation step would block sign-ups. If you leave it on, sign-up shows "check your email" instead of logging in. An existing database needs `db/migrate-step6.sql` and `db/migrate-step7.sql` (both only add columns and indexes).

The schema turns on row level security for all four tables with no policies. That blocks Supabase's public REST API; the Express server connects as the database owner, so it still works. Free projects pause after about a week of inactivity, so open the dashboard before a demo.

### 2. PayPal sandbox

1. At developer.paypal.com (Sandbox mode), open **Apps & Credentials** and create a **Merchant** app. Copy the **Client ID** and **Secret**.
2. Under **Testing tools, Sandbox accounts**, use a **Personal** account as the buyer. Its email and password are what you type into the PayPal popup. (Don't use the Business account; a seller can't pay themselves.)

### 3. Environment variables

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Supabase transaction pooler connection string |
| `PAYPAL_CLIENT_ID` | Sandbox app client ID (public; sent to the browser) |
| `PAYPAL_CLIENT_SECRET` | Sandbox app secret (server only; never sent to the browser) |
| `PAYPAL_API_BASE` | `https://api-m.sandbox.paypal.com` for the sandbox |
| `SUPABASE_URL` | Project URL (Supabase > Project Settings > API). Public. With no URL and key, logins are switched off and guests still work |
| `SUPABASE_ANON_KEY` | The public "anon" / publishable key from the same page. Never use the secret or service-role key |
| `ADMIN_KEY` | Staff key for `/admin.html`: at least 16 random characters. With no key, the admin API refuses everyone |
| `PORT` | Local port, default 3000 (ignored on Vercel) |

`.env` is git-ignored. Only `.env.example` is committed. Generate an admin key with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
```

## Deploy on Vercel

1. Import the GitHub repository as a new Vercel project.
2. Set **Framework Preset** to **Express**. (Without it, `/api/*` returns Vercel's own 404.)
3. Add the seven environment variables above (everything except `PORT`) under **Settings, Environment Variables**.
4. Deploy. After changing an environment variable later, redeploy (a new push also does it); running deployments don't pick up changes.

Check `https://<your-site>/api/health`: it should say `{"status":"ok","database":"connected"}`.

## How a payment works

1. The browser sends only item ids and quantities, plus name, email, pickup time and the damage protection choice. It never sends prices. A purchase may also carry proof of a returned rental (the rental order's private token and the rental line id); the server works out the credit itself.
2. `POST /api/checkout/create`: the server checks the pickup slot, looks up the real prices in the database, saves a `pending` order, and creates a PayPal order for the server-computed total.
3. The buyer approves in the PayPal popup.
4. `POST /api/checkout/capture`: the server captures the payment, then checks the PayPal order is `COMPLETED`, belongs to our order, and is in USD for the exact total. Only then is the order marked `paid`. Repeating the call is harmless.
5. The buyer lands on `/order.html?t=<private token>`.

Pickup slots follow the store hours (every 30 minutes; Mon to Fri 10:00 to 17:30, Sat 10:00 to 13:30, closed Sunday, 14 days ahead, Eastern time) and are generated and validated on the server.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Server and database check |
| `GET /api/products`, `GET /api/products/:slug` | Catalog, search and filters |
| `GET /api/config` | Public settings (PayPal client ID and environment, damage protection price) |
| `GET /api/pickup-slots` | Pickup times the server will accept |
| `POST /api/checkout/create`, `POST /api/checkout/capture` | Payment flow above (rate limited) |
| `GET /api/orders/by-token/:token` | A paid order, by its private UUID token (404 otherwise), with any rental credits it can still use |
| `GET /api/orders/by-token/:token/qr.svg` | The QR pickup pass (an SVG that opens the order page) |
| `GET /api/me/orders` | The logged-in customer's paid orders; needs `Authorization: Bearer <login token>` |
| `GET /api/admin/orders` | All orders; needs the `x-admin-key` header |
| `POST /api/admin/orders/GL-1001/returned` | Staff mark a rental returned; starts the 14-day credit window |

## Security notes

- All database queries are parameterized.
- Prices are always read from the database; the amount PayPal charges is checked again after capture.
- Rent-to-own credit is worked out on the server from the database. The browser only proves it owns a returned rental with the order's private token. A rental can be used once (unique index), only for the same product, and only within 14 days of the staff-set return time.
- Order confirmations use a random UUID, not the guessable order number. Tokens are kept out of the server log, and the confirmation page is not cached and sends no referrer.
- The admin key is compared in constant time, fails closed when unset or too short, and is rate limited.
- The checkout, order and admin endpoints are rate limited. The counters live in each server instance's memory, so on Vercel this is a best-effort brake rather than a hard limit.
- Passwords go from the browser straight to Supabase Auth; our server never sees one. The server only receives the login token and asks Supabase who it belongs to. A bad or expired token is a 401, never silently a guest order. An order's `user_id` comes only from that verified token, never from the request body.
- Secrets live only in `.env` and Vercel's environment variables.

## Project layout

```
public/        pages (index, product, cart, checkout, order, login, signup, my-orders, admin, policies), js/, css/
src/           index.js (Express app), db.js, orders.js, pricing.js, qr.js, paypal.js, pickup.js, auth.js, users.js, routes/
db/            schema.sql, seed.sql, migrate-step6.sql and migrate-step7.sql (add the newer columns to an existing database)
test/          node:test unit tests (pickup times, order validation, pricing and rent-to-own credit, capture, PayPal checks, admin key, login token checks, QR, due dates)
TESTING.md     how to test each feature, for teammates
AI_NOTES.md    prompts used, every mistake and how it was fixed, design decisions
```

## Known limitations (class project)

- Accounts are email and password only (no password reset page, no email confirmation, no social login). Guest orders are not added to an account made later. No emails are sent.
- Charged: item prices plus optional damage protection, minus any rent-to-own credit. There is no deposit, and cleaning and late fees are settled by staff at the desk. No sales tax is added.
- Staff mark a rental as returned in the admin page; the site doesn't track returns by itself.
- A rental fee can't make an order free: an order total must stay above $0.
- A rental's "return by" date is the pickup date plus the rental days; if that is a Sunday (desk closed) it moves to Monday.
- Orders can't be cancelled or refunded from the site.
