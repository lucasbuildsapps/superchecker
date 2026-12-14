-- Mandje database schema (SQLite). Every fact that comes from outside carries
-- its source, collection method and timestamp so the UI can show provenance.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,                -- e.g. 'checkjebon', 'openfoodfacts', 'community'
  name TEXT NOT NULL,
  url TEXT,
  license TEXT,
  collection_method TEXT NOT NULL,    -- 'open_dataset' | 'user_contribution' | 'official_api'
  description TEXT,
  last_import_at TEXT,
  data_as_of TEXT,                    -- timestamp of the data itself (not of our import)
  record_count INTEGER
);

CREATE TABLE IF NOT EXISTS retailers (
  id TEXT PRIMARY KEY,                -- 'ah', 'jumbo', ...
  name TEXT NOT NULL,
  website TEXT,
  product_url_base TEXT,
  price_source_id TEXT REFERENCES data_sources(id),
  price_source_note TEXT,             -- e.g. 'Lidl prices via boodschaapje.nl'
  coverage_status TEXT NOT NULL,      -- 'prices' | 'no_data' | 'planned'
  coverage_note TEXT,
  sort_order INTEGER DEFAULT 100
);

-- Open Food Facts records for products sold in NL (barcode-level).
CREATE TABLE IF NOT EXISTS off_products (
  code TEXT PRIMARY KEY,              -- EAN / barcode
  name TEXT NOT NULL,
  generic_name TEXT,
  brands TEXT,
  quantity TEXT,
  size_value REAL,
  size_unit TEXT,
  categories TEXT,
  categories_tags TEXT,
  labels_tags TEXT,
  stores TEXT,
  ingredients TEXT,
  allergens TEXT,
  traces TEXT,
  serving_size TEXT,
  nutriscore TEXT,
  nova INTEGER,
  image_url TEXT,
  image_small_url TEXT,
  energy_kcal REAL, fat REAL, saturated_fat REAL, carbs REAL, sugars REAL, fiber REAL, protein REAL, salt REAL,
  last_modified TEXT,
  match_key TEXT,
  match_key_sorted TEXT,
  match_key_name TEXT
);
CREATE INDEX IF NOT EXISTS off_match_key ON off_products(match_key);
CREATE INDEX IF NOT EXISTS off_match_key_sorted ON off_products(match_key_sorted);

-- A canonical product: a cluster of retailer offers that we believe are the same item.
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  identity_key TEXT UNIQUE,           -- null-able: offers we can't match get their own product
  name TEXT NOT NULL,
  core_name TEXT NOT NULL,            -- name without own-brand prefix / size, for alternatives
  own_brand TEXT,                     -- e.g. 'ah' when this is an own-brand product
  size_text TEXT,
  size_value REAL,
  size_unit TEXT,
  off_code TEXT REFERENCES off_products(code),
  off_match_method TEXT,              -- 'brand_name_size_exact' | 'brand_name_size_tokens'
  off_match_confidence REAL,
  min_price_cents INTEGER,
  max_price_cents INTEGER,
  min_unit_price_cents INTEGER,
  unit_basis TEXT,
  retailer_count INTEGER DEFAULT 0,
  category TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS products_core ON products(core_name);
CREATE INDEX IF NOT EXISTS products_off ON products(off_code);

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY,
  retailer_id TEXT NOT NULL REFERENCES retailers(id),
  retailer_ref TEXT NOT NULL,         -- retailer's product id / slug
  url TEXT,
  name TEXT NOT NULL,
  size_text TEXT,
  size_value REAL,
  size_unit TEXT,
  size_approx INTEGER DEFAULT 0,
  price_cents INTEGER,                -- shelf price as published online
  promo_price_cents INTEGER,          -- null = unknown (source has no promo data)
  loyalty_price_cents INTEGER,        -- null = unknown
  unit_price_cents INTEGER,
  unit_basis TEXT,                    -- 'kg' | 'l' | 'piece'
  product_id INTEGER REFERENCES products(id),
  match_method TEXT,                  -- how offer joined its product: 'identity_key' | 'single'
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  verification TEXT NOT NULL DEFAULT 'third_party', -- 'verified' | 'third_party' | 'community' | 'estimate'
  observed_at TEXT NOT NULL,          -- when the price was observed by the source
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (retailer_id, retailer_ref)
);
CREATE INDEX IF NOT EXISTS offers_product ON offers(product_id);

CREATE TABLE IF NOT EXISTS offer_prices (
  offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  observed_on TEXT NOT NULL,          -- YYYY-MM-DD of the source snapshot
  price_cents INTEGER NOT NULL,
  source_id TEXT NOT NULL,
  PRIMARY KEY (offer_id, observed_on)
);

CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(
  name, core_name, extra,
  content='', tokenize = "unicode61 remove_diacritics 2"
);

-- Users & personal data ----------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,                  -- null for anonymous (device) users
  password_hash TEXT,
  display_name TEXT,
  lang TEXT DEFAULT 'nl',
  prefs TEXT DEFAULT '{}',            -- JSON: preferred retailers, diet, branch ids
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS list_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  free_text TEXT,                     -- for items not linked to a product
  quantity INTEGER NOT NULL DEFAULT 1,
  checked INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS favourites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);

-- Store navigation -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  retailer_id TEXT NOT NULL REFERENCES retailers(id),
  name TEXT NOT NULL,
  street TEXT,
  city TEXT,
  postcode TEXT,
  lat REAL, lon REAL,
  source TEXT NOT NULL,               -- 'community' | dataset id
  verification TEXT NOT NULL,         -- 'verified' | 'community' | 'unverified'
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

-- Store layout as a simple grid of named zones (aisles/departments), drawn by contributors.
CREATE TABLE IF NOT EXISTS store_zones (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  label TEXT NOT NULL,                -- 'Gang 4' / 'Zuivel'
  kind TEXT NOT NULL DEFAULT 'aisle', -- 'aisle' | 'department' | 'entrance' | 'checkout'
  x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, -- grid cells
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_locations (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  zone_id TEXT REFERENCES store_zones(id) ON DELETE SET NULL,
  aisle TEXT,
  shelf TEXT,
  note TEXT,
  verification TEXT NOT NULL DEFAULT 'community', -- 'verified' | 'community' | 'estimate'
  confirmations INTEGER NOT NULL DEFAULT 1,
  disputes INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ploc_store_product ON product_locations(store_id, product_id);

CREATE TABLE IF NOT EXISTS location_votes (
  location_id TEXT NOT NULL REFERENCES product_locations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote INTEGER NOT NULL,              -- +1 confirm, -1 dispute
  created_at TEXT NOT NULL,
  PRIMARY KEY (location_id, user_id)
);

-- Recipes are written by users themselves (no third-party recipe content is copied).
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  servings INTEGER NOT NULL DEFAULT 2,
  instructions TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recipes_user ON recipes(user_id);
CREATE TABLE IF NOT EXISTS recipe_items (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  text TEXT NOT NULL,                 -- the ingredient line as the user wrote it
  product_id INTEGER REFERENCES products(id), -- optional: a product the user picked
  packs INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0
);
