# Crescent PetroChem — Phase 1 website audit and proposed CSS architecture

**8 December 2026 • Audit only • Approval required before refactoring**

The supplied brief asks for a complete source audit followed by approval, before any design-system/CSS implementation. No ZIP was attached; the existing Crescent PetroChem Sites repository was inspected instead. The export uses commit `7021438fe7019eb029855e943c6b228c9ff182bf`, including the latest-five pricing overview and dedicated product histories. The Annual Reports module has now been implemented and published as a separate approved feature. This audit has been updated to cover it; the proposed global CSS refactor remains unimplemented.

This report is based on HTML, CSS, JavaScript, templates, asset signatures and automated source checks. **It is not a complete computed-style, screen-reader or visual-regression audit.** A targeted browser check of the new About Us annual-report empty state, two Admin views and PDF upload dialog was performed. A populated report/email-client flow was not manually exercised in the browser. Overflow, exact contrast, interaction behavior and before/after equivalence require browser testing during the approved implementation. Existing automated application tests are reported separately.

## A. Existing project overview

| Item | Inspected result |
|---|---|
| Checked-in HTML files | 8: Home, About, Industries, four product source pages, Admin |
| Stylesheets | 3: `public/styles.css`, `public/price-updates.css`, `public/admin/admin.css` |
| Browser JavaScript | 4 files: `script.js`, `price-updates.js`, `annual-reports.js`, `admin/admin.js` |
| Backend source | 5 Worker modules: core/admin, catalogue, enquiries, prices and annual reports |
| Other JavaScript | 2 build/dev `.mjs` files and 5 `.test.mjs` files |
| Embedded `<style>` blocks / inline HTML style attributes | 0 / 0 in the eight source HTML files |
| Brand images | `assets/hero.png` and `assets/logo.png`; no asset removal proposed |
| Local fonts | None; public fonts are requested from Google Fonts |
| Browser framework / third-party JS | No React/Vue/jQuery or external script dependency found |
| Build dependencies | Node standard-library build and test tooling; no package dependencies declared |
| Runtime | Worker routing and SSR, D1 data, private R2 files; not a static-only site |

The catalogue's four product pages are rendered from database records using the About page's header/footer shell. Pricing has a generated overview plus `/price-updates/<product-slug>.html` histories, not checked-in HTML files. Admin is one HTML document with multiple views: users, profile, audit, catalogue, enquiries, pricing and downloads. These runtime templates must be updated alongside static files; editing only the eight HTML files would miss important stylesheet references.

### Current stylesheet mapping

| Page / route family | Current CSS | Current browser JS |
|---|---|---|
| `/` and `/index.html` | `/styles.css` | `/script.js` |
| `/about.html` | `/styles.css` | `/script.js` + `/annual-reports.js` |
| `/industries.html` | `/styles.css` | `/script.js` |
| `/polypropylene.html` | `/styles.css` | `/script.js` |
| `/polyethylene.html` | `/styles.css` | `/script.js` |
| `/polyvinyl-chloride.html` | `/styles.css` | `/script.js` |
| `/elastomers.html` | `/styles.css` | `/script.js` |
| `/price-updates.html` | `/styles.css` + `/price-updates.css` | `/script.js` + `/price-updates.js` |
| All four `/price-updates/<slug>.html` histories | `/styles.css` + `/price-updates.css` | `/script.js` + `/price-updates.js` |
| `/admin` and Admin views | `/admin/admin.css` | `/admin/admin.js` |

Static source-reference checks found no missing local targets. Twelve external URL references in source HTML point to `crescentpetrochem.in`; generated catalogue/pricing links can replace legacy source links at runtime. External HTTP responses and anchor behavior were not exhaustively tested. Both checked-in images are referenced by the site, so neither is a removal candidate.

The original product HTML sources are retained in the package, but the backend's catalogue data determines current public grades and product presentation. Download/API endpoints are not HTML pages and need no stylesheet.

## B. Findings and proposed treatment

### Typography and hierarchy

`styles.css` uses DM Sans for body text and Manrope for H1–H3, with Arial fallbacks. The public body is 15px. Global public H1 is `clamp(40px,4.7vw,70px)`, H2 is `clamp(29px,3vw,42px)`, and component-specific headings have additional rules. H4–H6 have no explicit shared typography standard. Public navigation and buttons are 13px; several labels, captions and decorative material labels use 6–12px. Not all small labels are task-critical: decorative pellet-art labels should not be treated as normal body copy.

Admin intentionally uses a system font at `16px/1.6`, H2 at `1.8rem` and H3 at `1.15rem`. This is an intentional application context, not proof that the public design is wrong. Price cards use 24px H3 and 14px dates; the pricing dialog uses 30px headings.

**Necessary proposed corrections:** move repeated values into semantic tokens, establish explicit heading/body defaults, and raise task-critical labels/controls to at least 14px and public body text to 16px. The larger body/label sizes may change wrapping and heights and must be visually reviewed. Preserve existing large display typography and decorative art. Keep an explicit Admin system-font exception initially, rather than changing its visual identity while merging CSS. A later choice to give Admin the public brand fonts is optional and requires approval.

### Brand colours and tokens

Existing public tokens are `--navy:#102b41`, `--ink:#182e3e`, `--muted:#64717b`, `--orange:#e77b47`, `--cream:#f7f7f3`, and `--line:#dce1e2`. Admin also uses navy `#102b41` and accent `#e77b47`, but different contextual ink, background, border and muted colours. Pricing has additional hardcoded surface/text/border colours including `#d5dee5`, `#415b6c`, `#eef2f5` and `#f17445`.

This is incomplete centralisation, not evidence that every differing colour is accidental. Material illustrations have legitimate green, PVC and graphite themes. Preserve those and the existing cream background; do not introduce a new palette. Consolidate exact repeated values first. Review `#f17445` against the approved orange before deciding whether to unify it, since that would change the card edge colour. Keep contextual Admin states rather than replacing every success/warning/error with one brand colour.

### Duplication, specificity and cascade

The reproducible inventory found 15 **exact selector strings shared between public and Admin stylesheets**, including `:root`, `body`, `h2`, `.eyebrow`, `label`, `dialog`, `.text-button` and `textarea`. Those sheets currently load in separate contexts. Their shared names are a consolidation risk, not a present cross-page collision. Simply appending all three files into one file would apply Admin body, labels and modal styles to the public site.

Repeated selectors within the same source/context include `.product-tabs .wrap`, `.grade-table`, `.grade-table tbody th`, `.grade-table td:nth-child(3)` and `.price-upload-card h3`. Some are deliberate progressive overrides: price H3 starts with a margin and receives a later `margin-top:0`; grade-table minimum widths change as document actions were added. Merge their **final effective declarations**, preserving media order and table scroll behavior. Do not remove an earlier rule without evaluating which declarations survive it.

Selectors such as `.grade-table tbody th`, `.grade-table td:nth-child(3)`, `.brand img+.brand-fallback`, and `.product-art .material.rubber b` encode meaningful component structure. They are not inherently redundant. Prefer lower-specificity reusable classes only where the current structural relationship is unnecessary. IDs on pricing controls are JavaScript contracts and should not be casually renamed for CSS neatness.

The inventory counts four `!important` occurrences across the three sheets. These include global hidden-state protection; do not blanket-remove `!important`. The exact counts are source-parser results, not a full CSS semantic analysis.

### Unused and page-specific rules

The public pricing filter controls were removed in the last approved change, but `.price-public-filters` and `.price-clear` rules remain in `price-updates.css`. Inspection of `worker/prices.js` confirms they are no longer emitted by the pricing renderer. These are specific cleanup candidates after approval. Do not extrapolate from this to deleting all pricing styles: cards, version badges, dialogs and pagination remain functional.

Unique product material art, About timeline, industry layouts, pricing history sections and Admin workspace/dialog layouts should remain component sections within the one stylesheet. Do not erase their distinct visual treatment merely to reduce rule count. Dynamically added product/grade classes, badge states and hidden-state rules cannot be judged unused from static HTML alone.

### Responsive design

Source breakpoints are 1500px minimum, and maximums at 1050, 900, 760, 700 and 650px. Public 1050px queries repeat four times, and 760px five times. Admin 700px repeats three times; pricing 650px repeats twice. Repetition itself is harmless but makes maintenance harder.

Keep 1050px public navigation/layout changes and 760px public mobile changes. Preserve 900px Admin form/table behavior, 700px Admin navigation/workspace behavior and 650px pricing controls where they are genuinely needed. Consolidate equivalent media blocks **without reordering conflicting declarations**. Do not move everything to a fashionable new 768px cutoff before checking 760–768px behavior.

Grade tables intentionally use minimum widths and scroll containers, so scrolling inside the table is not the same as whole-page overflow. Long titles, filenames, email addresses, form columns and newly increased typography require tests at 1440, 1280, 768 and 390px, as well as immediately around each retained breakpoint. No full multi-viewport overflow or mobile-navigation certification is claimed.

### Components and JavaScript contracts

Common components are container/section wrappers, site header/footer, product dropdown, buttons, inline links, breadcrumbs, cards, forms, badges, tables, status messages and dialogs. Reuse semantic component tokens and modifiers, while retaining public versus Admin layout variants.

| Behavior | Existing contract to preserve |
|---|---|
| Main navigation | `.menu`, `nav`, `.product-menu`, `.products-toggle`, `.products-dropdown`, `aria-expanded`, hidden dropdown |
| Logo fallback | `#logo`, `.brand-fallback`, adjacent logo/fallback structure; `script.js` sets inline `display` only on load error |
| Enquiry submission | `#enquiry`, form names including product/grade/industry, `#form-status`, UUID idempotency and backend routes |
| Grade filtering | `#grade-search`, `#grade-family`, table first three columns, `.grade-count`, `.grade-empty`, `.grade-reset` |
| Excel gate | `[data-price-id]`, product/title/date data attributes, `#price-download-dialog`, `#price-download-form`, mobile/website fields, status and ready-link IDs |
| Admin navigation | `[data-view]`, `[data-permission]`, `.view`, view IDs, `hidden`, current-view state |
| Admin operations | Form `elements` names; all dialog/list/row IDs; `data-close-dialog`; permission checks and CSRF |

Do not rename these contracts unless every producer/consumer and test is updated together. Broadly selecting `nav` works today because the main navigation occurs first; a future reusable-header refactor should explicitly target the site navigation to avoid ambiguity on pages with pagination nav. The audit does not propose rewriting business logic.

### Performance, assets and accessibility

- `hero.png` is a 1672×941 PNG at 2,524,312 bytes. Consider losslessly equivalent WebP/AVIF variants and responsive delivery as a separate approved optimisation; preserve the original and visual crop.
- `logo.png` is actually JPEG/JFIF data, 400×100, at 7,430 bytes. The Worker sends MIME based on `.png`; align format/extension/MIME in an approved correction and update every reference. No image has been deleted or replaced in this audit.
- Google Fonts are loaded with CSS `@import`, adding an external request chain. Font self-hosting or moving font loading into document head is an optional performance change with licensing/CSP/deployment checks.
- Source supports visible keyboard focus, semantic buttons, dialog elements and reduced-motion rules. Retain those. Actual contrast, dialog focus return, mobile tap sizes, font loading and screen-reader behavior have not been freshly tested.
- No embedded/inline HTML CSS was found. The logo fallback's runtime style assignment is a small behavioral exception, not an embedded stylesheet. A future class toggle is reasonable if tested.
- Static HTML is minified/compact; reformatting can improve maintenance but should be separated from behavioral changes. No third-party JS library was found to remove.

## C. Proposed design system — values for approval

No new font family or brand colour is proposed. Map current values into semantic names, keeping contextual exceptions explicit.

| Token / rule | Proposed value | Basis and impact |
|---|---|---|
| `--font-body` | `'DM Sans', Arial, sans-serif` | Existing public family |
| `--font-heading` | `'Manrope', Arial, sans-serif` | Existing public family |
| `--font-admin` | Existing system stack | Preserve Admin context |
| Body | `1rem`, line-height `1.6` | Raise public 15→16px; Admin already 16px |
| H1 display | `clamp(2.5rem,4.7vw,4.375rem)`, line-height `1.12` | Existing 40→70px display scale |
| H2 | `clamp(1.8125rem,3vw,2.625rem)`, line-height `1.25` | Existing 29→42px scale |
| H3 | `1.5rem`, line-height `1.3` | Existing 24px price/card context; compact and material-card exceptions retained |
| H4 / H5 / H6 | `1.25rem` / `1.125rem` / `1rem`, line-height `1.35` | Proposed semantic defaults; no forced display redesign |
| Controls / labels | At least `.875rem` | Accessibility correction requiring wrapping review |
| Secondary metadata | `.8125rem` where suitable | Decorative/secondary only; primary dates remain 14px+ |
| `--color-primary` | `#102b41` | Existing navy |
| `--color-accent` | `#e77b47` | Existing orange |
| `--color-heading` / body | `#182e3e` | Existing public ink |
| `--color-muted` | `#64717b` | Existing public muted text |
| Surface | `#ffffff`, contextual `#f7f7f3` | Existing white/cream |
| Border | `#dce1e2` | Existing public border |
| Button hover | `#f29566` public; preserve Admin `#f09262` modifier initially | Both extracted, not invented |
| Focus | `#e77b47` public; preserve Admin `#c46a34` context | Retain existing visible focus behavior |
| Admin ink / muted / surface | `#173347` / `#596c7a` / `#f3f6f8` | Explicit existing context values |

Spacing tokens: 4, 8, 12, 16, 20, 24, 32, 40, 56, 64 and 85px reflect existing spacing vocabulary; preserve local values such as 18/28px where required by current layouts. Use semantic section/container tokens instead of rounding every existing gap. The public container stays 1280px maximum and `calc(100% - 112px)` at desktop, with its existing responsive gutters. Preserve Admin sidebar/workspace widths separately.

Initial radius tokens: public buttons 2px; Admin controls 5px and buttons 6px. Initial transition token: 200ms for existing public hover transitions. Preserve existing material shadows as illustration-specific rules; do not turn every card into the same shadowed component. Use existing 400/500/600/700/800 weights with context modifiers; avoid inventing new downloadable font weights.

Proposed component classes include `.site-public`, `.admin-app`, `.container`, `.section`, `.section-heading`, `.button` with variants, `.form-control`, `.card`, `.badge`, `.table-scroll`, `.dialog`, `.site-header` and `.site-footer`. These are a naming proposal, not a mandate to rename stable JS hooks. Keep layout modifiers for product art and Admin. Scope Admin theme and broad element selectors under `.admin-app`, and public layout styles under `.site-public`, to prevent merged-sheet collisions. Keep one shared reset and accessible hidden behavior. Keep separate app font tokens while sharing the global typography vocabulary.

Breakpoints are documented constants in comments, not CSS custom properties in media queries. CSS variables cannot be directly substituted into standard `@media` query conditions without a build transform. No such transform is proposed.

## D. Exact proposed `main.css` organisation

Only one stylesheet would be shipped and linked, `/css/main.css`, after approval:

```css
/* 01. FONT LOADING — existing DM Sans and Manrope only */
/* 02. ROOT DESIGN TOKENS — colour, type, space, sizing, radius, motion */
/* 03. RESET AND BASE — one reset, box sizing, hidden state */
/* 04. GLOBAL TYPOGRAPHY — shared scale, explicit public/Admin exceptions */
/* 05. LAYOUT — containers, section spacing, grids, scroll containers */
/* 06. SITE HEADER AND NAVIGATION — desktop, dropdown and mobile states */
/* 07. BUTTONS AND LINKS — primary, secondary, outline, inline variants */
/* 08. REUSABLE COMPONENTS — forms, tables, badges, cards, dialogs, messages */
/* 09. UNIQUE COMPONENTS — material art, timeline, industries, price history */
/* 10. ADMIN WORKSPACE — scoped theme, sidebar, views, access, list dialogs */
/* 11. SITE FOOTER */
/* 12. MOTION — existing transitions and reduced-motion overrides */
/* 13. RESPONSIVE — consolidated equivalent queries, preserved order */
/* 14. ACCESSIBILITY — visible focus, skip links and intentional helpers */
```

Update stylesheet references in **all eight source HTML files and generated product/pricing shells**. Adjust CSS asset paths: a stylesheet moved from `/styles.css` to `/css/main.css` needs `../assets/hero.png` or absolute `/assets/hero.png`. Keep the Admin CSP compatible with self-hosted styles. Replace legacy links only after every required rule and context is accounted for. Consolidate actual declarations and tokens rather than concatenating three files. Do not remove assets or font families.

## E. Page-wise impact and regression scope

| Page / scope | Identified source concern | Proposed change | Expected visual impact |
|---|---|---|---|
| Home (`index.html`) | Small public labels/body; hardcoded values; shared header/form styles | Central tokens/components; readability adjustments; one CSS reference | None for layout/art; minor wrapping risk from accessible type |
| About (`about.html`) | Public typography variants; shell used by dynamic pages | Preserve timeline/art; unify shared typography and shell stylesheet | None/minor; verify template consumers |
| Industries (`industries.html`) | Unique cards/layout coexist with generic component rules | Keep industry-specific section; reuse shared headings/controls | None/minor |
| Polypropylene (`polypropylene.html` + SSR) | Grade-table cascade and JS column dependency | Consolidate effective widths/scroll rules; preserve selectors/data | None; verify family/search/PDF actions |
| Polyethylene (`polyethylene.html` + SSR) | Same table contracts; distinct material theme | Reuse table component; retain PE theme | None/minor text wrapping |
| PVC (`polyvinyl-chloride.html` + SSR) | Same table contracts; distinct PVC material treatment | Shared table rules; preserve unique art | None/minor text wrapping |
| Elastomers (`elastomers.html` + SSR) | PBR/SBR art has intentional different sizing | Preserve illustration exceptions; consolidate shared table/layout | None/minor text wrapping |
| Admin (`admin/index.html`, every view) | System font/theme; broad selectors collide if blindly merged | Scope Admin context; preserve all view/dialog/form contracts | None intended; full form/navigation regression required |
| Price overview (generated) | Removed filter CSS remains; repeated H3 rule | Keep latest five per product, view-all links, dialogs; remove verified dead filter rules | None intended |
| PP history (generated) | Nested route and shared shell/price CSS | One absolute stylesheet URL; preserve date order/pagination/gate | None intended |
| PE history (generated) | Same shared contracts | Same component migration | None intended |
| PVC history (generated) | Same shared contracts | Same component migration | None intended |
| Elastomers history (generated) | Same shared contracts | Same component migration | None intended |

Visual impact is an implementation target, not a verified before/after result. Dynamically created products should inherit the shared components; test one additional product in staging rather than assuming only four products forever.

## F. Approval checkpoint and implementation boundaries

**Changes proposed:** one organised `main.css`, semantic design tokens, scoped public/Admin contexts, carefully merged effective declarations, removed confirmed obsolete pricing-filter styles, updated stylesheet/asset references, and readable task-critical typography. Correct the logo's extension/MIME mismatch with updated references.

**Preserve:** page content and section order, approved visual direction, illustration colours/shadows, product themes, images/crops, current navigation behavior, enquiry/Admin/price flows, identifiers used by JavaScript, backend access controls and file privacy. The MySQL work is independent; no database switch is necessary to consolidate CSS.

**Necessary versus optional:** collision prevention, complete stylesheet coverage, valid image MIME and maintained JS contracts are necessary to a safe consolidation. Readability corrections are proposed with explicit visual review. Self-hosting fonts, new image formats, redesigns, changed material art, new effects and unifying the Admin font are optional and excluded from initial implementation.

**Risks/dependencies:** moving CSS changes relative asset URLs; merging public/Admin globals without scoping breaks both; rule reordering can change responsive table widths; typography changes affect wrapping; generated pages and dynamically-created products can be missed; frontend refactoring does not validate a MySQL backend. The owner must approve this architecture and the listed readability/image corrections before Phase 2.

After approval, capture baseline renders and compare at 1440, 1280, 768 and 390px, plus existing breakpoint boundaries. Test keyboard navigation, dropdowns, mobile menu, enquiry submission, Admin permissions/forms/dialogs, grade filtering/PDF actions, latest-five product sections, history pagination, mobile gate and download reports. Test reduced motion, image fallback and long content. No full before/after or 1440/1280/768/390px visual regression is claimed in this delivery.

**Approval requested:** approve the architecture above and confirm whether to proceed with Phase 2 CSS standardisation, preserving the existing design. Until then, no refactoring or publication is performed.

## Annual Reports addendum — feature implementation and updated audit

**Scope completed:** About Us now has a backend-rendered Annual reports section before its final CTA. It lists only published, unarchived financial years and provides a Request PDF modal. Form fields are name, company, email and mobile with country code. The request reference confirms receipt for manual review. No document is publicly exposed and no email is automatically dispatched. The existing page story, leadership, recognition, navigation and footer remain in place.

**Styles:** this feature adds scoped `.annual-*` components to existing `styles.css` and `admin/admin.css`; it does not introduce a fourth stylesheet or implement the proposed main.css consolidation. New labels/buttons/dates are 14px or larger, form inputs/body copy are 16px, colours use the existing navy/orange tokens, and the report card stacks below 650px. Existing theme/layout rules still require the broader consolidation described above. The report modal and Admin forms are deliberate distinct components; do not deduplicate them by appearance alone.

**Generated page coverage:** `worker/annual-reports.js` replaces the About HTML `ANNUAL_REPORTS` marker and appends its modal/script at runtime. This is separate from catalogue product rendering, so products do not acquire report request forms. A future stylesheet refactor must preserve the marker, runtime insertion and single-page script guard. No new public HTML route is added. About uses the same stylesheet; annual PDF and email endpoints are authenticated Admin responses, not pages to style.

**JavaScript contracts:** preserve `[data-annual-report]`, `data-annual-year`, `#annual-request-dialog`, `#annual-request-form`, `#annual-request-close`, `#annual-selected-year`, `#annual-request-result`, field names and submission UUID. Admin adds `reports` and `reportrequests` view IDs, `reports.manage`, annual upload/filter/list/detail IDs, email draft form and status actions. All selectors and `data-close-dialog` hooks must be maintained across HTML/JS changes. Draft-download links hide when the note changes until saved again.

**Data/privacy/access:** visitor email and phone are confined to authenticated request views and draft/PDF exports. PDFs live in private R2 with immutable versions and SHA-256. Each request snapshots its year/title and PDF ID. Subject/recipient validation, MIME encoding, same-origin/CSRF checks, role checks, optimistic revisions and rate limits are implemented. Older versions remain accessible to Admin for historical requests after replacement/archive. Mark sent is explicitly manual, with no delivery guarantee. A full external penetration test is not claimed.

**Updated page-wise impact:** About adds the financial section/modal and public script; Admin adds Annual reports and Report requests views plus upload/review dialogs. Other public pages retain their layouts. `pdfUploadFile` was extracted from catalogue PDF validation for shared validation; existing PDF tests pass. Four annual-report tests extend the suite to 17 tests. Browser verified empty-state About rendering, Admin navigation/lists and upload dialog; PDF/version/request/MIME/permissions/date/rate behavior was tested in the backend suite. Real mail-client interoperability and full responsive baseline comparison remain unverified.

**Follow-up:** upload the actual annual-report PDFs in Admin (none were supplied); perform a real end-to-end request and review in the administrator's chosen mail client; undertake the original global-CSS refactor only after its explicit approval. No new request for that approval is required to use this completed module.
