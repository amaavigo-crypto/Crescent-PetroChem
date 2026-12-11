# Developer guide — Crescent PetroChem to MySQL

8 December 2026 • Source `7021438fe7019eb029855e943c6b228c9ff182bf` • Annual Reports module published; MySQL migration not performed.

## Current implementation

The public website and Admin are HTML/CSS/vanilla JavaScript. `scripts/build.mjs` bundles public assets, catalogue seeds and five Worker modules into `dist/server/index.js`. The application runs on Cloudflare Workers through ChatGPT Sites, with D1 as `DB` and R2 as `BUCKET`. The source Node development server uses an in-memory SQLite database and mock identity; it is not a production server.

Dynamic product pages and their grade tables are rendered by `worker/catalog.js`. Price overview and product histories are rendered by `worker/prices.js`. The eight checked-in HTML files are therefore not a complete static export of every runtime page. Copying `public/` to Apache alone loses Admin APIs, enquiries, live catalogue data, PDF permissions, mobile capture and price history.

## Schema and mappings

| Tables | Records |
|---|---|
| `admin_users` | Login IDs, display names, email, roles, salted password hashes, account flags |
| `admin_sessions` | Server sessions, hashed tokens, CSRF values, platform identity and expiry |
| `admin_auth_limits` | Login attempt counters |
| `admin_audit` | Administrator action history |
| `catalog_products` | Product presentation metadata, publication and archive state |
| `catalog_grades` | Grade, family, application, one optional technical PDF reference |
| `catalog_imports` | Original catalogue import marker |
| `website_enquiries` | Product/general/Get in touch submissions, status and historical context |
| `enquiry_rate_limits` | Enquiry submission counters |
| `price_updates` | Immutable Excel uploads, effective dates, notes, publication and archive state |
| `price_downloads` | Visitor mobile, product/file snapshot, request/grant metadata and first served time |
| `price_download_limits` | Price download request counters |

The supplied schema targets **MySQL 8.4**, not MariaDB or MySQL 5.7. It uses InnoDB, `utf8mb4`, explicit case-sensitive default collation, and case-insensitive identifier columns for username, slug and grade. Time instants remain signed `BIGINT` Unix milliseconds to match the current JavaScript. `effective_date` becomes `DATE` and must be returned as `YYYY-MM-DD` strings. `application_points` stays JSON-formatted text, checked as a JSON array, so the current `JSON.parse` behavior can be retained.

Foreign keys mirror the source: session→user, grade→product, price upload→product, with restrictive actions. Enquiry and download snapshot fields intentionally have no foreign keys: historical product names/file information must survive subsequent catalogue edits. No cascading deletion is introduced. All original columns are represented; indexes include uniqueness and the report/product access paths. Some `VARCHAR` bounds are more generous than the application limits; keep the application validation too.

SQLite `NOCASE` is not identical to MySQL's Unicode collation. The converter stops for non-ASCII or whitespace-sensitive username/slug/grade values for manual review. The developer must run the collation checks in staging before migration. Do not silently merge records.

## Import and migration sequence

1. Provision a separate MySQL development/staging database. Store credentials in a secret manager or private named MySQL login profile. Give the runtime account only the required data permissions; use a separate schema migration account.
2. Run `01-schema.sql` on an empty selected database. It deliberately has no destructive reset, no default admin password and no `IF NOT EXISTS` masking a partially incorrect schema. MySQL DDL commits independently; if a statement fails, inspect that separate staging database before restarting.
3. For a fresh demonstration installation only, run `02-optional-original-catalogue.sql`. It contains the original four products and 50 grades from `data/catalog-initial.json`, with no users, enquiries or price files. It is not an export of current edited products, added grades or uploaded documents. Do not use it after migrating real data.
4. For a real migration, obtain an authorized, consistent production D1 snapshot through the platform/account owner. This package has no production database-export capability or direct database credentials. Do not confuse the local preview database with production. Preserve the original snapshot privately and work on a copy.
5. Provide that snapshot as a SQLite database file matching the five supplied source migrations, then run:

```sh
python3 tools/export_sqlite_to_mysql.py --sqlite /private/source-snapshot.sqlite --output /private/crescent-data.sql
mysql --login-path=crescent-dev --database=crescent_petrochem < /private/crescent-data.sql
mysql --login-path=crescent-dev --database=crescent_petrochem < mysql/03-verification.sql
```

The converter opens the SQLite snapshot read-only. It verifies column parity, nullability, numeric ranges, column lengths, dates, enums, JSON arrays, selected identifier collisions and required product references before writing SQL. It refuses existing output names. Unicode text is emitted as hex-based UTF-8 expressions so quotes, backslashes, newlines and NULs do not become SQL syntax. Output and sidecars are private files (`0600`). This is an offline tool, not a production connection or API.

The generated `.counts.json` reports source and exported row counts per table. Sessions and rate-limit tables are deliberately excluded, so everyone logs in again. Served download reports are retained; unserved grants are excluded and retained grants are expired. Admin users retain their existing password hashes; no plaintext passwords are available or needed. All audit, catalogue, enquiry and price-history rows are otherwise migrated. No rows are silently truncated, merged or overwritten.

Run the mysql client without `--force`; stop at the first import error. The data script is transactional for InnoDB. Do not import it into populated tables. Compare exported row counts with `03-verification.sql`, especially the intentionally excluded ephemeral rows. The converter is not a replacement for final MySQL-side validation and backup review.

## PDF and Excel files

SQL stores file metadata and object keys, not the file bytes. The `.objects.json` sidecar enumerates referenced R2 keys for a separate authorized object export/copy. Include archived price files too; old history must remain recoverable. Either keep access to the existing R2 bucket or transfer the objects to a replacement private bucket and preserve their keys. If keys change, update the corresponding database references as part of a controlled migration.

Verify each referenced object exists, byte counts match metadata and downloaded PDF/Excel content matches the source checksum. This package contains the two checked-in brand images, but no production-uploaded PDFs or Excel workbooks. Do not expose the replacement bucket publicly: pricing files must remain behind mobile capture, short-lived visitor-bound grants and the served-download report; technical PDFs must obey current grade/product visibility checks.

## Backend changes required

The SQL files do not convert the backend automatically. Keep this work separate from the approved live site until staging passes.

| Source area | Required adaptation |
|---|---|
| `worker/index.js`: `env.DB.prepare`, `statement`, `batch` | Replace D1 calls with parameterized MySQL queries using a server-side driver/connection pool. Reproduce `first()`, `all().results`, and `run().meta.changes`, or refactor each caller. |
| `worker/index.js`: `identity`, `owner`, `current`, `newSession`, `rateKey` | Preserve identity verification with a trusted deployment proxy/provider, or implement a reviewed standalone identity flow. Never accept caller-supplied `oai-authenticated-user-*` headers from the public Internet. |
| `worker/index.js`: login/setup/user lifecycle | Preserve salted password verification, first-user protection, role checks, forced password changes, CSRF, same-origin checks, secure cookies and session revocation. Map MySQL duplicate-key errors to 409. |
| `worker/catalog.js`: `initialCatalog`, `uniqueWrite` | Translate `INSERT OR IGNORE` deliberately. Use targeted duplicate handling, not blanket error swallowing. Replace SQLite UNIQUE-message detection with the driver's duplicate-entry error. |
| `worker/enquiries.js`: `submitEnquiry`, `adminEnquiries` | Translate `COLLATE NOCASE`, SQLite concatenation and rate-limit upserts. Preserve submission UUID idempotency, snapshots, IST date boundaries and status revisions. |
| `worker/prices.js`: list/report and public listing | Translate concatenation and counters. MySQL 8.4 supports the window functions used for the latest five per product; retain product display order, effective date/created timestamp/id ordering and draft visibility. |
| `worker/catalog.js`, `worker/prices.js`: `env.BUCKET` | Provide equivalent private storage put/get/delete and streaming download behavior; do not replace gated pricing with public URLs. |
| `scripts/build.mjs`, `scripts/dev.mjs` | Build a production runtime/HTTP adapter for the selected host. The existing dev server's mock identity/session and in-memory storage must not be deployed. |
| `tests/*.test.mjs` | Retain functional tests and add real MySQL/R2-equivalent integration tests. The existing SQLite test adapter proves the current app, not MySQL compatibility. |

Use a conventional Node HTTP deployment with a MySQL pool, or a supported Workers-to-MySQL connection architecture. This handover does not provision either host, a database connection service, DNS or credentials. The MySQL driver must return `DATE` as strings and millisecond `BIGINT` columns as safe JavaScript integers with range checks. If the chosen driver returns BIGINT as strings, normalize them before date formatting, arithmetic or API responses. Keep JSON text as strings unless the parsing callers are updated.

### Exact SQL translation examples

SQLite's `||` is concatenation; MySQL's default `||` is logical OR. For the Admin price search, use:

```sql
INSTR(LOWER(CONCAT(u.title, ' ', u.file_name, ' ', p.name)), LOWER(?)) > 0
```

Use the same explicit `CONCAT` conversion for enquiry and download-report search. Keep parameters bound.

The three rate-limit tables have a column named `key`. Quote it as `` `key` `` in every MySQL query. For the hourly price counter reset, the original four parameters remain visitor key, current milliseconds, cutoff milliseconds, cutoff milliseconds:

```sql
INSERT INTO price_download_limits (`key`, `count`, window_start)
VALUES (?, 0, ?) AS incoming
ON DUPLICATE KEY UPDATE
  `count` = CASE WHEN price_download_limits.window_start < ?
                 THEN 0 ELSE price_download_limits.`count` END,
  window_start = CASE WHEN price_download_limits.window_start < ?
                 THEN incoming.window_start ELSE price_download_limits.window_start END;

UPDATE price_download_limits
SET `count` = `count` + 1
WHERE `key` = ? AND `count` < 20;
```

Keep `window_start` assignment last: assignment order must not change the previous-window comparison. Apply the corresponding thresholds to enquiries (10/hour) and login failures (15-minute window, source-specific attempt behavior). Use row locks/atomic statements and transactions where needed; do not implement counters as an unlocked SELECT then UPDATE. A plain `ON DUPLICATE KEY UPDATE id=id` can emulate a deliberate no-op duplicate insert for seed records, but it must not hide a collision belonging to a different record.

`env.DB.batch()` must become sequential parameterized statements on **one acquired connection in one transaction**, with rollback and release on failure. Concurrent pool calls are not equivalent. Preserve optimistic update conditions (`WHERE id=? AND revision=?`, incrementing revision on success) and map zero affected rows to 409. MySQL insert/upsert affected-row counts differ from D1; normalize only where meaningful, rather than assuming all writes return 1.

Replace `COLLATE NOCASE` with the chosen MySQL column collation or an explicit compatible collation. Keep case-sensitive default comparisons for stored token/hash/id values. Recheck ORDER BY under `ONLY_FULL_GROUP_BY`; the existing download-product list uses aggregate MAX and is compatible in shape.

### Password and account continuity

The source uses `pbkdf2$100000$<salt>$<hash>`, SHA-256, a 256-bit derived key, and the **UTF-8 text of the stored salt**, rather than decoded salt bytes. Preserve this exact verification behavior if existing hashes are migrated. Never create a hardcoded production password. Password upgrades, if desired, should rehash after a successful login. Invalidate sessions at cutover; reset-password and account-deactivation actions must revoke sessions too.

The application currently binds Admin sessions to the platform identity and uses an `__Host-` HttpOnly, Secure, SameSite=Strict cookie. External hosting does not automatically provide trusted ChatGPT identity or the Site's private audience. Choose and validate the target authentication policy before release; do not simply remove the identity guard. Bootstrap must remain owner-only, one-time and unavailable after setup.

## Cutover and rollback

Back up database and bucket, build/adapt in staging, and verify current-page behavior before touching production. During the eventual cutover, pause writes, take a final consistent snapshot and object inventory, import into a fresh target, reconcile counts/files, then switch traffic. Test new enquiries and downloads once traffic moves. Keep the previous deployment and backups for rollback. Do not run two writable versions with divergent databases; reconcile any writes before rolling traffic back.

Required acceptance coverage: login/forced-password changes and role denial; session revocation; CSRF; idempotent enquiries and report filters; all four product/grade tables; PDF replacement and visibility; Excel validation, archive/restore, mobile capture, grant expiry and visitor binding; download report snapshots; latest-five overview and complete per-product pagination; IST date cutoffs; race conditions; empty state; real file integrity. No CSS changes are required for MySQL migration.

## Official references consulted

- https://dev.mysql.com/doc/refman/8.4/en/insert-on-duplicate.html — MySQL upsert aliases and affected rows.
- https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html — CHECK constraints.
- https://dev.mysql.com/doc/refman/8.4/en/charset-binary-collations.html — case, binary collation and trailing-space behavior.

These references informed the schema and examples. Actual MySQL server execution is still required; see VALIDATION.md.

## Annual Reports module — implemented and published

The new source module is `worker/annual-reports.js`, browser behavior is `public/annual-reports.js`, and D1 migration `0004_annual_reports.sql` adds four tables:

| Table | Purpose / relationships |
|---|---|
| `annual_reports` | One unique canonical financial year (2026-2027), title, current PDF-version pointer, publication, archive and revision fields |
| `annual_report_files` | Immutable R2 key, file name, bytes, SHA-256, uploader and timestamp; FK to report |
| `annual_report_requests` | Visitor details, request reference/idempotency hash, report and PDF-version FKs, year/title snapshot, saved email subject/note, review/manual status and IST-compatible millisecond timestamps |
| `annual_report_limits` | Private per-visitor hourly counters; exclude from migration like other ephemeral limits |

`annual_reports.current_file_id` is an application-validated pointer rather than a cyclic SQL FK. This permits parent-before-child import while files have an enforced report FK. The migration tool and verification SQL check that the current file belongs to the same report. Request file IDs must also belong to their selected report. Preserve these checks in a MySQL implementation. Request FKs prevent deletion of referenced history. Soft archive hides a report, while Admin retains request/PDF access. Replacing a report stores a new file; no prior requested attachment is overwritten.

**Visitor flow:** About Us renders published years newest first. Request PDF opens a form for name, company, email and international mobile. Same-origin validation, honeypot, UUID idempotency and an hourly rate limit apply. Submission captures the selected current PDF version and creates a short email subject/note. The response contains only a request reference, never a public document key or other visitor records. No direct public PDF URL or automatic email is issued.

**Admin flow:** `reports.manage` is granted to Super Admin and Administrator, not Staff. Upload/create/edit/replace, publish/draft, archive/restore and request searches use this permission. Review a request, edit subject/note, Save reviewed email draft and download its .eml attachment. MIME generation verifies the stored PDF SHA-256, base64-encodes text/PDF, folds UTF-8 subject words and uses X-Unsent: 1. The recipient is the validated stored visitor email, not a browser-supplied draft recipient. A mail client that supports opening/editing such messages can send it. Gmail web is not wired to import the .eml as an outgoing draft; the PDF and note remain separately available. No external mailbox credentials or delivery service are configured. The site's Mark sent action records a manual confirmation; it cannot verify dispatch or delivery.

All report PDFs and draft emails are authenticated Admin endpoints. Review save/status/archive/upload mutations require same-origin, CSRF and matching revisions. Email-draft download is read-only and never changes a request to sent. Do not add a server-send endpoint without explicitly configuring a sender/service and retaining review-before-send behavior.

**Additional MySQL changes:** adapt annual-report D1 statements, quoted `key` counter/upsert, SQLite search concatenation, insert-select revision checks and `DB.batch` transactions on one connection. Keep file-version inserts and report updates atomic; stale revisions must not create a usable orphan file. Preserve report/request timestamps as BIGINT milliseconds, financial years as 9-character strings, and email bodies as Unicode text. Add the PDF-version object keys to the private R2 transfer inventory. The offline converter now migrates all annual reports, file versions, saved drafts and requests, but excludes annual_report_limits. It does not send any migrated draft.

**SQL installation paths:** full `01-schema.sql` creates 16 tables in an empty MySQL 8.4 database. `04-upgrade-annual-reports.sql` adds only the four annual tables to the previous 12-table MySQL schema. Back up first, run one matching path without --force, then run `03-verification.sql`. Neither script converts the running application to MySQL. No live annual PDFs or production records are included in the package.
