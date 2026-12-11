# Crescent PetroChem — MySQL developer handover

Prepared 8 December 2026. Source commit: `7021438fe7019eb029855e943c6b228c9ff182bf`.

This is a **database conversion and developer handover package**, not an already converted or deployed MySQL application. The Annual Reports module has been published on the existing live website. This package does not switch that website to MySQL. The attached CSS brief is addressed by a Phase 1 audit only; implementation awaits approval.

## Contents

| Path | Purpose |
|---|---|
| `mysql/01-schema.sql` | MySQL 8.4 schema for all 16 application tables; relationships, unique keys, indexes and checks |
| `mysql/02-optional-original-catalogue.sql` | Optional original source catalogue: four products, 50 grades; not current production data |
| `mysql/04-upgrade-annual-reports.sql` | Adds the four new annual-report tables to an existing installation of the earlier 12-table MySQL schema |
| `mysql/03-verification.sql` | Post-import count, integrity and collation checks |
| `tools/export_sqlite_to_mysql.py` | Offline converter for an owner-provided SQLite snapshot; creates SQL, row counts and an object-key checklist |
| `tools/schema-manifest.json` | Source-column parity and migration validation rules |
| `source-current/` | Unmodified tracked website, Admin, Worker backend, migrations, tests, build scripts and public assets |
| `docs/DEVELOPER-GUIDE.md` | Import sequence, data/file migration, backend changes, identity and cutover guidance |
| `docs/PHASE-1-WEBSITE-AUDIT.md` | Audit and proposed single-stylesheet architecture; no refactoring performed |
| `docs/source-audit-inventory.json` | Reproducible source inventory and evidence |
| `docs/VALIDATION.md` | Checks actually run and checks still required |
| `tests/test_handover.py` | Nine offline migration/packaging tests |
| `SHA256SUMS.txt` | Integrity hashes for package files |

## Start here

1. Read `docs/DEVELOPER-GUIDE.md` before running SQL.
2. On a separate development server, create a **new empty MySQL 8.4 database** with `utf8mb4_0900_bin` and InnoDB. Database creation, account creation and grants are intentionally not automated in these scripts.
3. Select that database and run `mysql/01-schema.sql`, without the mysql client's `--force` flag.
4. Choose **one** data path: migrate the owner's actual snapshot, OR run the optional original catalogue seed for a fresh demonstration catalogue. Never combine these paths.
5. Run `mysql/03-verification.sql` and the application's integration tests after backend adaptation.

Example, using a named MySQL connection profile already configured privately by the developer:

```sh
mysql --login-path=crescent-dev --database=crescent_petrochem < mysql/01-schema.sql
# Optional fresh installation only:
mysql --login-path=crescent-dev --database=crescent_petrochem < mysql/02-optional-original-catalogue.sql
mysql --login-path=crescent-dev --database=crescent_petrochem < mysql/03-verification.sql
```

No real passwords, API tokens, production user records, enquiry records, download records or uploaded PDFs/Excel files are included. Existing source includes clearly marked local-only preview/test credentials, which are not production credentials.

**Important:** `source-current/` still uses D1 and R2. Importing these scripts does not switch the live site to MySQL. HTML-only hosting will not provide its dynamic features. Read the backend changes in the guide.

## Annual Reports update
Admin now supports PDF uploads by financial year and visitor requests from About Us. Requests prepare an editable email subject/note, with an Admin-only .eml export containing the original requested PDF. Sending is manual in a compatible mail application; no SMTP provider or automated dispatch was configured. The 16-table schema includes report metadata, immutable PDF versions, requests and rate limits. Actual annual-report PDFs must be uploaded by the administrator.

If the earlier 12-table MySQL schema is already installed, back up that database and use **04-upgrade-annual-reports.sql**, not 01-schema.sql. For a fresh MySQL database use 01-schema.sql, which already includes all four tables; do not run the upgrade again.
# Crescent-PetroChem
