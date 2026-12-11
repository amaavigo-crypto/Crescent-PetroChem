CREATE TABLE price_updates (id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES catalog_products(id), title TEXT NOT NULL, effective_date TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', file_key TEXT NOT NULL, file_name TEXT NOT NULL, file_type TEXT NOT NULL, file_size INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0, archived_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, uploaded_by TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX price_updates_product_date ON price_updates(product_id,effective_date DESC,created_at DESC);
--> statement-breakpoint
CREATE TABLE price_downloads (id TEXT PRIMARY KEY, request_key TEXT NOT NULL UNIQUE, request_fingerprint TEXT NOT NULL, grant_hash TEXT NOT NULL UNIQUE, visitor_key TEXT NOT NULL, expires_at INTEGER NOT NULL, price_id TEXT NOT NULL, product_id TEXT NOT NULL, product_name TEXT NOT NULL, title TEXT NOT NULL, effective_date TEXT NOT NULL, file_name TEXT NOT NULL, mobile TEXT NOT NULL, source_page TEXT NOT NULL, created_at INTEGER NOT NULL, served_at INTEGER);
--> statement-breakpoint
CREATE INDEX price_downloads_served ON price_downloads(served_at DESC,id);
--> statement-breakpoint
CREATE INDEX price_downloads_product ON price_downloads(product_id,served_at DESC);
--> statement-breakpoint
CREATE TABLE price_download_limits (key TEXT PRIMARY KEY,count INTEGER NOT NULL,window_start INTEGER NOT NULL);
