-- Payment status for orders, kept apart from the fulfilment stage:
-- pending → paid / expired / cancelled. Additive and safe to re-run.
--
-- Apply with:  psql "$DATABASE_URL" -f drizzle/manual/2026-11-23_order_payment_status.sql
-- Run it as the app's own role. If a superuser runs it (as on the VPS), hand the new
-- type to the app role afterwards:
--   ALTER TYPE order_payment_status OWNER TO cfjersey;
BEGIN;

DO $$ BEGIN
  CREATE TYPE order_payment_status AS ENUM ('pending', 'paid', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE order_requests ADD COLUMN IF NOT EXISTS payment_status order_payment_status NOT NULL DEFAULT 'pending';
ALTER TABLE order_requests ADD COLUMN IF NOT EXISTS paid_at timestamptz;
CREATE INDEX IF NOT EXISTS order_requests_payment_status_idx ON order_requests (payment_status);

-- Until now "contacted" / "closed" meant the order was paid (online payments set it on confirmation).
UPDATE order_requests
SET payment_status = 'paid', paid_at = COALESCE(paid_at, contacted_at, created_at)
WHERE status <> 'new' AND payment_status = 'pending';

-- Unpaid orders past their payment window are marked expired by the server on start-up.

COMMIT;
