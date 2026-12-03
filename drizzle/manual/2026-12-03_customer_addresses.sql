-- Delivery addresses: an address book per customer account, and the address each order ships to
-- (copied from the address picked at checkout). Additive and safe to re-run.
--
-- Apply BEFORE deploying the code that reads these columns:
--   psql "$DATABASE_URL" -f drizzle/manual/2026-12-03_customer_addresses.sql
-- Run it as the app's own role. If a superuser runs it (as on the VPS), hand the new
-- objects to the app role afterwards:
--   ALTER TABLE customer_addresses OWNER TO cfjersey;
--   ALTER SEQUENCE customer_addresses_id_seq OWNER TO cfjersey;
BEGIN;

CREATE TABLE IF NOT EXISTS customer_addresses (
  id serial PRIMARY KEY,
  user_open_id varchar(64) NOT NULL,
  label varchar(40) NOT NULL DEFAULT '',
  recipient_name varchar(120) NOT NULL,
  phone varchar(40) NOT NULL,
  country varchar(2) NOT NULL,
  province varchar(120) NOT NULL DEFAULT '',
  city varchar(120) NOT NULL,
  district varchar(120) NOT NULL DEFAULT '',
  subdistrict varchar(120) NOT NULL DEFAULT '',
  postal_code varchar(12) NOT NULL,
  street text NOT NULL,
  landmark text NOT NULL DEFAULT '',
  latitude double precision,
  longitude double precision,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_addresses_user_open_id_idx ON customer_addresses (user_open_id);

ALTER TABLE order_requests ADD COLUMN IF NOT EXISTS shipping_address text;

COMMIT;
