# Crescent PetroChem account administration

The existing website is served unchanged from `public/`. `public/admin/` contains the administration interface. `worker/index.js` enforces authorization; `scripts/build.mjs` packages the website and Worker. D1 migrations are under `drizzle/`.

## Roles
- Super Admin: first account, protected against edits or password resets by other administrators. Use My account to edit its profile or password.
- Administrator: view/create/edit/activate/deactivate regular accounts, reset passwords, and view activity. Cannot create or alter a Super Admin.
- Staff: overview and own profile/password only.

## Authentication
The hosting platform's existing private ChatGPT sign-in is retained. Application login IDs/passwords are a second, independent account layer. Grant staff Site viewing access separately using Site sharing; creating an application user does not grant that access or send an invitation.

Passwords use salted PBKDF2-SHA256 (100,000 iterations, Web Crypto's Workers-supported limit). Plaintext passwords are never stored or retrievable. Admin accounts require passwords of 12–128 characters. Temporary passwords must be changed on first login.

Random 256-bit session tokens are stored only as SHA-256 hashes in D1. Cookies are Secure, HttpOnly, SameSite=Strict and expire after eight hours. Sessions are bound to the platform visitor identity. Mutations verify Origin and a session CSRF token. Login failures are limited to five per platform identity/login combination in 15 minutes.

Resetting a password, disabling an account or changing its role revokes all of its sessions. Changing one's own password revokes all old sessions and issues a new one.

## Initial account
Login ID: `vishal.shah`. The first Super Admin record is created through a one-time bootstrap operation; no password is seeded. The signed-in Site owner (verified against INITIAL_ADMIN_EMAIL from platform identity headers) chooses its first password at `/admin`.

## Runtime configuration
- `INITIAL_ADMIN_EMAIL`: verified Site owner's email; used only to authorize first-password setup.
- `ADMIN_BOOTSTRAP_TOKEN`: secret bootstrap authorization; endpoint inserts the initial account only when no users exist. Remove from runtime after successful initialization.
- D1 binding: `DB`.

Do not embed credentials or secrets in the source tree. Do not expose or trust identity headers directly when porting this Worker outside Sites; replace the hosting authentication boundary before external hosting.

## Verification
`npm run build` builds an ES-module Worker with all static assets and schema migrations. `npm test` tests authentication, first setup, role restrictions, CSRF, origin verification, forced password changes, reset/deactivation/role session revocation, rate limiting and preservation of existing website assets using Node's SQLite API with a D1 adapter.

Price-list editing and email delivery are outside this implementation.


## Product catalogue and technical PDFs

Super Admins and Administrators have `catalog.manage`. Staff cannot mutate catalogue records or upload PDFs. Open Products & grades to manage product page content, display order, publication status and grade records. Product URLs are fixed after creation. Archive hides a product or grade without deleting its records; restoring returns it to Draft.

`data/catalog-initial.json` captures the current four website products and 50 grade records (PP 17, PE 18, PVC 10, Elastomers 5). The one-time `/api/admin/catalog/import-initial` importer requires the runtime `CATALOG_IMPORT_TOKEN` secret and records `initial-product-pages-v1`. It is idempotent and does not overwrite subsequent edits. The secret is removed after successful production import. Dataset rows are intentionally outside schema migrations.

D1 stores products, grades and one PDF pointer per grade; R2 `BUCKET` stores PDF bytes. Uploads require an Admin session, CSRF, same-origin checks and a current record revision. PDFs must have a PDF filename/signature and be no larger than 10 MB. Replacement updates the single pointer and removes the old object; an unsuccessful upload retains the previous document. Archive retains the file for restoration.

Visitor download routes use `/technical-documents/{grade-id}.pdf` and require no application Admin login. The existing private Sites audience still applies. Downloads are attachments and are served only when both parent product and grade are published and not archived. Hiding or removing a record immediately removes download access. Missing PDFs display Available on request. Product tables, menu, homepage cards, enquiry options and family filters are rendered from the stored catalogue.

Run `npm test` for import fidelity, idempotence, role/CSRF checks, new product routes, optimistic concurrency, PDF validation/replacement/removal, attachment downloads and hidden-record access tests. Local preview uses an isolated database, in-memory bucket and a local-only mock sign-in route in scripts/dev.mjs; that script is not deployed. No preview data or QA documents are imported into production.


## Website enquiry listing

The website form now POSTs to `/api/enquiries` instead of opening an email draft. It validates and saves the contact name, company, email, selected product snapshot, grade, industry, message, source page and timestamps. Visitors see a reference number after successful storage. No email notification service is configured and no historical email-draft enquiries are imported.

Super Admins and Administrators have `enquiries.manage`. The Enquiries section supports keyword, product, status and IST date filters; newest-first listing; 25-row pagination; full enquiry details; and New / In Progress / Closed status updates. Status changes are revision-checked and audited. Staff and visitors cannot read enquiry records. Product and grade names are stored as received, so subsequent catalogue edits do not rewrite historical enquiries.

Submissions use UUID idempotency keys with request fingerprints, same-origin JSON checks, a honeypot and a 10-per-hour limit per platform visitor (or hashed client IP on a public site). Raw client identifiers are not stored. Repeating the same successful request returns its existing reference instead of creating a duplicate. Source query parameters are dropped before storage.

`drizzle/0002_enquiries.sql` adds the enquiries and submission-limit tables. No backfill or seed data is required. `tests/enquiries.test.mjs` checks persistence, context capture, duplicate retries, validation, permissions, filters, status updates, pagination and IST date boundaries. Local browser QA verified the website form-to-admin flow and status updates without creating production test records.

## Price updates and download reporting
- Admin > Price updates accepts one Excel workbook (.xlsx or legacy .xls, maximum 10 MB) per product per upload. Choose any valid effective date, including historical dates. Upload timestamps are automatic and shown in IST. Draft is the default. Publish when ready; the product must also be published.
- Every upload is an independent immutable file/version. Editing changes title, notes, effective date and publication only. Upload a new workbook for a revision. Archive hides a file and revokes outstanding visitor links; restore returns it as a draft. No historical file or report is deleted.
- /price-updates.html lists all published product uploads with product and effective-date filters, newest effective date first. Future dates are marked Upcoming; latest effective is marked per product. All website price links point here. Old reference URLs remain in catalogue metadata only.
- A visitor enters a mobile number with country code before requesting a download. Numbers are normalized to international +country-code format; they are visitor supplied, not OTP verified. The form discloses capture of number, file and time.
- Files stay in private R2 storage. The public API issues hashed, visitor-bound grants valid for 10 minutes. Hidden uploads or products cannot be downloaded even with an earlier grant. Same-origin requests, bounded uploads, CSRF, role checks and request limits apply. Visitor-facing responses never expose mobile numbers, R2 keys or report records.
- Admin > Price downloads shows submitted mobile, product and price-list snapshot, effective date, filename and first served time in IST. Search and product/date filters use 25-row pages. Numbers and download data are restricted to Super Admin and Administrator roles. Staff cannot view them.
- Only file-serving GET requests appear in reports. Preparing a link or HEAD requests do not count; retries using the same request do not duplicate a record. A served response is not proof of a completed browser save.
- Migration 0003_prices.sql adds price_updates, price_downloads and rate-limit tables without changing existing data. No client workbooks were supplied, so production starts with no price uploads; historic files can be uploaded individually using their effective dates. No demonstration data is shipped.
- Validation: npm run build; npm test (12 tests across account, catalogue, enquiries and price flows). Browser checked the visitor history page, all four product choices, Admin upload form and download report.

### Product-wise pricing pages
The Price Updates overview now groups all published products in catalogue display order. Each section shows up to five published, non-archived uploads ordered by effective date descending, then upload timestamp descending. A View all price lists link follows each product, including empty products. There are no public search or filter controls.

Dedicated product histories live at /price-updates/<product-slug>.html. They show all visible versions in the same order, with 20 records per page and Previous/Next navigation. Existing ?product= links redirect to the dedicated page. Home and product pricing links now use dedicated histories. Draft/archived products return 404, and their price files remain protected by the existing download gate. No database migration or price-data changes are required.

## Annual reports and administrator-reviewed email drafts
- Admin > Annual reports: create a financial year (e.g. 2026-2027), upload a PDF up to 10 MB, optionally set a title, and publish it on About Us. One report per financial year. Saved financial years are fixed. Edit to replace its PDF; each replacement is an immutable version retained for earlier requests. Archive hides the year; restore returns it as a draft.
- About Us shows published years dynamically, newest first. Visitors use Request PDF and submit name, company, email and mobile with country code. The website records a reference and an initial email subject/note. No public PDF URL is issued and no email is sent automatically.
- Admin > Report requests: search/filter by contact/reference, year, status and IST date; review a request, edit subject/note, Save reviewed email draft, then Download email draft (.eml). The RFC 822 draft contains the visitor recipient, UTF-8 note and original requested PDF attachment, with X-Unsent: 1. Open it in a compatible mail client and send it there. Gmail web does not automatically import .eml as an editable outgoing draft; use the separately available PDF and email note there.
- Mark sent after sending records an administrator's confirmation, not verified dispatch/delivery. Closing and reopening are available. No SMTP/API provider, sender credentials or mail delivery was configured.
- Request details, email drafts and all report PDF versions are restricted to Super Admin/Administrator (reports.manage). Draft download does not change sent status. The PDF hash is verified before MIME generation. Request retries are idempotent, form submission requires same origin, request rate is bounded, and Admin mutations enforce CSRF and optimistic revisions.
- Migration 0004_annual_reports.sql adds four tables (16 total): annual_reports, annual_report_files, annual_report_requests and annual_report_limits. No actual annual-report PDF was supplied; production starts empty.
- Validation: 17 application tests passed, including four annual-report cases. Browser checked About Us annual-report empty state, both Admin views and upload form. Full populated browser/email-client flow is covered by backend tests but was not manually exercised in the browser or mail client.
