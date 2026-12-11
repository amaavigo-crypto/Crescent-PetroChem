CREATE TABLE catalog_products (id TEXT PRIMARY KEY, legacy_key TEXT UNIQUE, slug TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL, short_code TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', family_label TEXT NOT NULL DEFAULT '', application_points TEXT NOT NULL DEFAULT '[]', tone TEXT NOT NULL DEFAULT 'pp', catalogue_url TEXT NOT NULL DEFAULT '', price_url TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0, archived_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE catalog_grades (id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES catalog_products(id), grade_code TEXT NOT NULL COLLATE NOCASE, family TEXT NOT NULL, application TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0, archived_at INTEGER, pdf_key TEXT, pdf_name TEXT, pdf_size INTEGER, pdf_uploaded_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(product_id,grade_code));
--> statement-breakpoint
CREATE INDEX catalog_grades_product ON catalog_grades(product_id,sort_order);
--> statement-breakpoint
CREATE TABLE catalog_imports (import_key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);
