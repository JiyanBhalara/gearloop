-- Step 6 (rent-to-own credit, damage protection). For a database that already has the step 5 tables.
-- Paste into the Supabase SQL editor and run. It only ADDS columns and one index, never changes
-- or deletes data, and it is safe to run more than once. (A fresh database gets all of this from schema.sql.)

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS damage_protection_cents INTEGER NOT NULL DEFAULT 0 CHECK (damage_protection_cents >= 0),
  ADD COLUMN IF NOT EXISTS returned_at TIMESTAMPTZ;

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS credit_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_cents >= 0),
  ADD COLUMN IF NOT EXISTS credit_source_item_id INTEGER REFERENCES order_items(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS order_items_credit_source_key
  ON order_items (credit_source_item_id) WHERE credit_source_item_id IS NOT NULL;
