CREATE TABLE annual_reports (id TEXT PRIMARY KEY, financial_year TEXT NOT NULL UNIQUE, title TEXT NOT NULL, current_file_id TEXT, published INTEGER NOT NULL DEFAULT 0, archived_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE annual_report_files (id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES annual_reports(id), file_key TEXT NOT NULL, file_name TEXT NOT NULL, file_size INTEGER NOT NULL, sha256 TEXT NOT NULL, uploaded_by TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX annual_report_files_report ON annual_report_files(report_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE annual_report_requests (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, request_key TEXT NOT NULL UNIQUE, request_fingerprint TEXT NOT NULL, report_id TEXT NOT NULL REFERENCES annual_reports(id), file_id TEXT NOT NULL REFERENCES annual_report_files(id), financial_year TEXT NOT NULL, report_title TEXT NOT NULL, name TEXT NOT NULL, company TEXT NOT NULL, email TEXT NOT NULL, mobile TEXT NOT NULL, source_page TEXT NOT NULL, draft_subject TEXT NOT NULL, draft_body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','prepared','sent','closed')), revision INTEGER NOT NULL DEFAULT 1, prepared_at INTEGER, sent_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT);
--> statement-breakpoint
CREATE INDEX annual_report_requests_created ON annual_report_requests(created_at DESC,id);
--> statement-breakpoint
CREATE INDEX annual_report_requests_year ON annual_report_requests(financial_year,created_at DESC);
--> statement-breakpoint
CREATE INDEX annual_report_requests_status ON annual_report_requests(status,created_at DESC);
--> statement-breakpoint
CREATE TABLE annual_report_limits (key TEXT PRIMARY KEY,count INTEGER NOT NULL,window_start INTEGER NOT NULL);
