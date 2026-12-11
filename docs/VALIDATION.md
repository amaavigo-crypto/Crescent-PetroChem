# Validation record

8 December 2026. This file distinguishes implemented artifacts, observed checks and work still required.

| Check | Result |
|---|---|
| Source inventory | Eight HTML, three CSS, four browser JS; five Worker modules, two build/dev scripts, five application test files |
| Current repository commit | `7021438fe7019eb029855e943c6b228c9ff182bf` |
| MySQL schema/source column parity | All 16 source tables represented; checked by offline test |
| Optional original seed | Four products and 50 grades, checked by offline test |
| Converter tests | Nine tests pass: schema/seed, Unicode/escape safety, empty/private output, user-hash continuity/session exclusion, length validation, served-report preservation/grant expiry, schema mismatch rejection |
| Current application tests | 17 application tests pass on Node's SQLite adapter; current D1 implementation only |
| Current build | Build succeeds for the unmodified source snapshot |
| ZIP and checksum verification | Package entries and SHA-256 manifest checked after creation |
| Real MySQL server import | **Not executed**: no MySQL server/client or Docker was available in this environment |
| Production database export | **Not included**: only original source catalogue seed; offline converter requires an owner-provided production snapshot |
| Uploaded R2 PDFs/Excel | **Not included**: copy separately using an authorized object inventory |
| MySQL backend deployment | **Not implemented/deployed**: exact code changes and staging acceptance steps documented |
| CSS refactor | **Not performed**, per the supplied approval checkpoint |
| Targeted browser check | About annual-report empty state, Admin annual-report/request lists and upload dialog checked. Populated browser/mail-client flow and full viewport regression remain unverified |
| Live site publication/change | Annual Reports module published; no MySQL cutover or global CSS refactor |

Before a production MySQL cutover, execute every SQL file on a real MySQL 8.4 staging server, run MySQL-backed integration tests, reconcile actual data/file counts, verify trusted identity on the target host and perform the cutover/rollback checks in the developer guide.

Reproduce offline handover checks:

```sh
python3 -m unittest discover -s tests -v
python3 tools/audit_source.py
```

Reproduce current application checks (Node 24 environment with `node:sqlite`):

```sh
cd source-current
npm run build
npm test
```

These current-source checks do not make the SQL scripts or server runtime MySQL-tested.

## Annual Reports verification update
- Four new application tests pass: upload/dynamic year/validation; visitor request validation and idempotency; immutable replacement and reviewed MIME attachment; visibility/retention/role/date/rate-limit/integrity checks.
- Two new offline handover tests pass: annual PDF-version and saved-draft migration, and rejection of a mismatched current PDF pointer.
- No real MySQL server, SMTP provider or email client interoperability test was available/performed. No actual email was sent.
- Source includes five ordered schema migrations and 16 total tables. Upgrade script adds only the four annual tables.
