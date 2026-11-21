-- Customer country (decides the payment methods at checkout) and the Wise payments ledger
-- used to match incoming transfers to orders. Additive and safe to re-run.
--
-- Apply with:  psql "$DATABASE_URL" -f drizzle/manual/2026-11-21_user_country_and_wise_payments.sql
-- Run it as the app's own role. If a superuser runs it (as on the VPS), hand the new
-- objects to the app role afterwards:
--   ALTER TABLE wise_payments OWNER TO cfjersey;
--   ALTER TYPE wise_payment_status OWNER TO cfjersey;
BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS country varchar(2);

DO $$ BEGIN
  CREATE TYPE wise_payment_status AS ENUM ('matched', 'suggested', 'review', 'ignored');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS wise_payments (
  id serial PRIMARY KEY,
  wise_reference varchar(64) NOT NULL UNIQUE,
  currency varchar(3) NOT NULL,
  amount numeric(14, 2) NOT NULL,
  sender_name text,
  payment_reference text,
  description text,
  received_at timestamptz NOT NULL,
  status wise_payment_status NOT NULL,
  order_reference varchar(32),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS wise_payments_status_idx ON wise_payments (status);

COMMIT;
