CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS admin_users (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'owner' CHECK(role IN ('owner','manager','operator')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  contact VARCHAR(160) NOT NULL DEFAULT '',
  phone VARCHAR(120) NOT NULL DEFAULT '',
  terms VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'prospect' CHECK(status IN ('prospect','verified','active','inactive')),
  website TEXT NOT NULL DEFAULT '',
  provider_type VARCHAR(24) NOT NULL DEFAULT 'local',
  fulfillment_mode VARCHAR(32) NOT NULL DEFAULT 'manual',
  dropship_supported BOOLEAN NOT NULL DEFAULT FALSE,
  shipping_policy VARCHAR(1000) NOT NULL DEFAULT '',
  returns_policy VARCHAR(1000) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description VARCHAR(1000) NOT NULL DEFAULT '',
  price NUMERIC(12,2) NOT NULL CHECK(price>0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0),
  reserved_stock INTEGER NOT NULL DEFAULT 0 CHECK(reserved_stock>=0),
  emoji VARCHAR(8) NOT NULL DEFAULT '✦',
  active BOOLEAN NOT NULL DEFAULT FALSE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  supplier_id BIGINT REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_sku VARCHAR(120) NOT NULL DEFAULT '',
  cost_price NUMERIC(12,2) CHECK(cost_price IS NULL OR cost_price>=0),
  image_url TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  shipping_days SMALLINT NOT NULL DEFAULT 0 CHECK(shipping_days>=0),
  sourcing_status VARCHAR(20) NOT NULL DEFAULT 'unverified',
  stock_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(reserved_stock<=stock)
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL UNIQUE,
  customer_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address VARCHAR(500) NOT NULL,
  subtotal NUMERIC(12,2) NOT NULL CHECK(subtotal>=0),
  total NUMERIC(12,2) NOT NULL CHECK(total>=0),
  shipping_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK(shipping_cost>=0),
  quote_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  shipping_carrier VARCHAR(120) NOT NULL DEFAULT '',
  shipping_estimate_days SMALLINT,
  shipping_note VARCHAR(500) NOT NULL DEFAULT '',
  stock_reserved BOOLEAN NOT NULL DEFAULT FALSE,
  reservation_expires_at TIMESTAMPTZ,
  privacy_accepted_at TIMESTAMPTZ,
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','stock_confirmed','awaiting_payment','paid','processing','shipped','delivered','cancelled','incident')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unverified' CHECK(payment_status IN ('unverified','verified','refunded')),
  items JSONB NOT NULL,
  payment_verified_at TIMESTAMPTZ,
  tracking_number VARCHAR(120),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_events (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_products_supplier_status ON products(supplier_id,sourcing_status,active);
CREATE INDEX IF NOT EXISTS idx_orders_reservation_expiry ON orders(reservation_expires_at) WHERE stock_reserved=TRUE;
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id,created_at DESC);
