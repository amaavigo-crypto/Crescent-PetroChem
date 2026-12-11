CREATE TABLE website_enquiries (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, request_key TEXT NOT NULL UNIQUE, request_fingerprint TEXT NOT NULL, name TEXT NOT NULL, company TEXT NOT NULL, email TEXT NOT NULL, product_id TEXT, product_name TEXT NOT NULL DEFAULT '', grade_id TEXT, grade_code TEXT NOT NULL DEFAULT '', industry TEXT NOT NULL DEFAULT '', message TEXT NOT NULL, source_page TEXT NOT NULL DEFAULT '/', status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','closed')), revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT);
--> statement-breakpoint
CREATE INDEX website_enquiries_created ON website_enquiries(created_at DESC,id);
--> statement-breakpoint
CREATE INDEX website_enquiries_status ON website_enquiries(status,created_at DESC);
--> statement-breakpoint
CREATE INDEX website_enquiries_product ON website_enquiries(product_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE enquiry_rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL);
