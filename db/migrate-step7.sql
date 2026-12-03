-- Step 7 (customer accounts). For a database that already has the step 6 tables.
-- Paste into the Supabase SQL editor and run. It only ADDS a column and an index, never changes or deletes data,
-- and it is safe to run more than once. (A fresh database gets this from schema.sql.)

ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id UUID;
CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders (user_id) WHERE user_id IS NOT NULL;
