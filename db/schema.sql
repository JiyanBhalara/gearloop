-- GearLoop schema. Paste into the Supabase SQL editor and run once.
-- Prices are whole cents (INTEGER) to avoid floating-point rounding errors.

-- To start over during development, uncomment these lines first. THIS DELETES ALL DATA.
-- DROP TABLE IF EXISTS order_items, orders, product_options, products CASCADE;

CREATE TABLE products (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,            -- used in URLs: product.html?slug=trailhead-2p-tent
  name        TEXT NOT NULL,
  activity    TEXT NOT NULL CHECK (activity IN ('camping', 'hiking')),
  description TEXT NOT NULL
);

-- Each row is one way to get a product: rent 3 days, rent 7 days, buy new, or buy used.
CREATE TABLE product_options (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('rent', 'buy')),
  rental_days INTEGER,
  condition   TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  -- Rentals need a length and no condition; purchases need a condition and no length.
  -- 'fair' is a used grade in the condition policy (Like new / Good / Fair).
  CHECK (
    (kind = 'rent' AND rental_days IN (3, 7) AND condition IS NULL) OR
    (kind = 'buy'  AND rental_days IS NULL   AND condition IN ('new', 'like_new', 'good', 'fair'))
  ),
  -- Stops duplicates like two "rent 3 days" rows for one product (NULLs count as equal here).
  UNIQUE NULLS NOT DISTINCT (product_id, kind, rental_days, condition)
);

CREATE TABLE orders (
  id                INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  order_number      TEXT GENERATED ALWAYS AS ('GL-' || id) STORED,   -- e.g. GL-1001
  -- Random token for the confirmation link. Order numbers count up, so they're guessable.
  public_token      UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  customer_name     TEXT NOT NULL,
  email             TEXT NOT NULL,
  pickup_at         TIMESTAMPTZ NOT NULL,      -- pickup slot at the GearLoop desk
  total_cents       INTEGER NOT NULL CHECK (total_cents >= 0),
  -- 'pending' until PayPal confirms the payment on the server; only then 'paid'.
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paypal_order_id   TEXT,
  paypal_capture_id TEXT,
  paid_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Optional damage protection ($5 per rented item), already included in total_cents.
  damage_protection_cents INTEGER NOT NULL DEFAULT 0 CHECK (damage_protection_cents >= 0),
  -- Set by staff when the rented gear comes back. Starts the 14-day rent-to-own credit window.
  returned_at       TIMESTAMPTZ,
  -- The logged-in customer (Supabase Auth user id), or NULL for a guest. Shown on the "My orders" page.
  user_id           UUID
);
CREATE INDEX orders_user_id_idx ON orders (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE order_items (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id         INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  option_id        INTEGER NOT NULL REFERENCES product_options(id),
  -- Copies taken at checkout, so later price or name changes don't rewrite old orders.
  product_name     TEXT NOT NULL,
  option_label     TEXT NOT NULL,              -- e.g. "Rent 7 days", "Buy used (like new)"
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  quantity         INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 5),
  -- Rent-to-own: the rental line whose fee was taken off this purchase, and how much was taken off.
  credit_cents          INTEGER NOT NULL DEFAULT 0 CHECK (credit_cents >= 0),
  credit_source_item_id INTEGER REFERENCES order_items(id) ON DELETE SET NULL
);

-- A rental can be turned into credit only once.
CREATE UNIQUE INDEX order_items_credit_source_key ON order_items (credit_source_item_id) WHERE credit_source_item_id IS NOT NULL;

-- A PayPal order or capture belongs to exactly one of our orders (NULLs are allowed until payment).
CREATE UNIQUE INDEX orders_paypal_order_id_key   ON orders (paypal_order_id)   WHERE paypal_order_id IS NOT NULL;
CREATE UNIQUE INDEX orders_paypal_capture_id_key ON orders (paypal_capture_id) WHERE paypal_capture_id IS NOT NULL;

-- Supabase exposes tables through a public REST API. Row level security with no policies
-- blocks that API completely. Our Express server connects as the database owner, which
-- bypasses RLS, so it keeps working.
ALTER TABLE products        ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders          ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items     ENABLE ROW LEVEL SECURITY;
