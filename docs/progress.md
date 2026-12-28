# Progress

## Phase 0 — Foundation and verification harness

Status: **Complete**

Delivered:

- Root Electron/backend package and separate `frontend/` Next.js package with lockfiles.
- TypeScript configurations for backend/tests and frontend; oxlint and oxfmt configurations that
  exclude `FloCafe/`, `assets/`, build output, and git internals.
- Electron shell with single-instance lock, typed preload bridge (`window.sevenaseb.getAppInfo`),
  context isolation, sandboxed renderer, navigation/window-open guards, load retry, and graceful
  server shutdown.
- Express service apps for POS (`:3001`), KDS (`:3002`), and Server App (`:3003`) with health
  endpoints, security headers, static file serving, SPA fallback, and JSON API 404s.
- `dev-server.js` combined backend runner, `.env.example`, build scripts, port cleanup script,
  and baseline tests for ports, security policy, window options, and HTTP service apps.

Verification:

- `npm run verify` passes (format check, lint, typecheck, tests, backend build, frontend build).
- `node dev-server.js` responds on all three health endpoints and serves each page.
- Electron smoke launch loads `http://127.0.0.1:3001/`; preload bridge returns app name, version,
  and platform.

## Phase 1 — 7aseb design system and app shell

Status: **Complete**

Delivered:

- Brand tokens from `assets/styling/theme.css` mapped into Tailwind v4 theme variables, with
  derived light/dark semantic tokens (`app-bg`, `surface`, `surface-2`, `surface-hover`, `accent`,
  `accent-soft`, `ink`, `muted`, `line`, status colors, ring, and shadow).
- Bundled local fonts via `@fontsource-variable/cairo` and
  `@fontsource-variable/noto-sans-arabic`; no network font requests.
- Arabic-first RTL and English LTR runtime switching through `use-intl` messages and Radix
  `DirectionProvider`; theme and locale persist in `localStorage` under `sevenaseb:preferences`
  with a pre-paint init script and `useSyncExternalStore` preference store.
- UI primitives in `frontend/src/components/ui/`: button, input, label, select, dialog, drawer,
  tabs, card, badge, table, toaster, money, empty state, and asset-backed `AppIcon` (CSS mask using
  the SVG icons copied from `assets/icons/`).
- Responsive app shell at `frontend/src/app/(app)/`: desktop sidebar, sticky top bar, mobile
  drawer navigation, skip link, language/theme controls, and active-route handling with
  `normalizePathname`.
- Placeholder routes for all planned sidebar sections via static `generateStaticParams`; each
  shows its planned phase and localized description.
- Internal unlisted component gallery at `/design` covering colors, typography, money formatting,
  buttons, badges, fields, select, tabs, cards, tables, empty states, dialog, drawer, and toasts.
- Updated standalone `/kds` and `/server` placeholder pages to use the same theme, locale controls,
  and translations.

Verification:

- `npm run verify` passes (format check, lint, typecheck, 16 tests, backend build, frontend build).
- Static export emits 15 pages (`/`, nine section placeholders, `/design`, `/kds`, `/server`, and
  not-found variants) with no missing-message errors in the build log.
- Electron CDP checks confirmed at desktop (1440×900) and mobile (390×844) viewports:
  - Arabic RTL default and English LTR after toggle, persisted across reloads.
  - Light/dark switching and persistence; font loading status `loaded`; no horizontal overflow.
  - Mobile sidebar hidden, 44×44 menu button visible, drawer opens with 10 nav links, navigation to
    `/pos/` works and closes the drawer.
  - Dialog opens/closes; drawer and tabs switch content; toasts render; select renders all three
    options; no console or runtime log errors during checks; standalone `/kds` is localized.
  - Screenshots inspected for desktop Arabic/English light/dark, mobile home, mobile drawer,
    design gallery, and dialog.

## Phase 2 — Data layer, settings, backup foundation

Status: **Complete**

Delivered:

- SQLite connection helper (`main/db/connection.ts`) using `better-sqlite3` with WAL mode,
  foreign keys, `synchronous = NORMAL`, and a 5000 ms busy timeout.
- Migration runner (`main/db/migration-runner.ts`) with `schema_migrations`, `app_meta`
  `schema_version` mirroring, transactional per-migration execution, registry validation, and
  fail-closed `DatabaseVersionError` for newer databases. Foundation migration creates `app_meta`
  and `settings` tables.
- Application database bootstrapper (`main/db/database-service.ts`) resolving data paths, creating
  directories, opening and migrating the database, and creating a `pre-migration-*.db` backup
  before upgrading an existing database.
- Backup/restore primitives (`main/db/backup.ts`): unique timestamped online SQLite backups,
  validation of missing/empty/non-SQLite/unreadable/foreign databases, integrity checks, and
  restore with temp-file replacement plus an automatic `pre-restore-*.db` recovery copy.
- Settings contract (`shared/settings.ts`) with defaults, normalization (trimmed store name,
  uppercase currency/country codes), IANA timezone validation, per-field issues, full/partial
  validation, and stored-value repair. `GET /api/settings` and `PATCH /api/settings` persist under
  the `app.settings` key through `main/services/settings-service.ts`.
- HTTP foundation: structured logger (`main/logging/logger.ts`), `X-Operation-Id` request/response
  context with UUID fallback, `{ error: { code, message, issues?, operationId } }` envelope,
  validation and invalid-JSON handling, 404 API envelope, and `/api` rate limiting (600/min
  default, `429 rate_limited` in the envelope).
- Frontend API client (`frontend/src/lib/api-client.ts`) restricted to same-origin `/api/` paths
  with JSON handling, operation IDs, timeout/abort/network mapping to `ApiError`, plus typed
  settings helpers in `frontend/src/lib/settings-api.ts`.
- Electron and `dev:server` now open the database, start the POS server with it, and close it
  during shutdown. `dev-server.js` reports the active database path.
- Native/test tooling: `postinstall`/`rebuild:native` rebuild `better-sqlite3` for the installed
  Electron version; `scripts/run-tests.cjs` and `scripts/run-electron-node.cjs` run tests and
  `dev:server` under Electron's Node runtime (`ELECTRON_RUN_AS_NODE=1`).
- Tests added for settings validation, database connection/migrations/upgrade/pre-migration
  backups, backup/restore round-trips and invalid backups, settings HTTP API, operation IDs, rate
  limiting, and frontend API client behavior.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **42 tests**, backend build,
  frontend static build with 0 `MISSING_MESSAGE` entries.
- Fresh-database migration, upgrade migration preserving rows/adding columns, idempotent re-run,
  newer-database fail-closed behavior, pre-migration backup creation, backup-inspection failure
  modes, and backup/restore round-trip (including recovery copy) are covered by passing tests.
- Electron CDP smoke against an isolated `SEVENASEB_DATA_DIR` confirmed DB file/backups directory
  creation, settings GET/PATCH, validation error envelope with operation ID, and persisted values
  after a full Electron relaunch.
- `SEVENASEB_DATA_DIR=<temp> node scripts/run-electron-node.cjs dev-server.js` starts POS, KDS,
  and Server App, serves `/api/settings`, and creates the SQLite database under the temp data dir.

## Phase 3 — Setup, authentication, roles, audit

Status: **Complete**

Delivered:

- **Migration 3.2 (`0002-auth-audit`):** adds `users`, `sessions`, and `audit_log` tables with
  role/active constraints and session/audit indexes. Existing Phase 2 databases upgrade through
  the migration runner with a pre-migration backup.
- **Validation (`shared/auth.ts`, `shared/settings.ts`):** setup input (store, tax, owner),
  login, quick switch, PIN, create/update user, and tax settings validation with field-level
  issues, normalization, and unknown-field rejection. Settings defaults now include
  `taxEnabled: false` and `taxRate: 0` (0-100, max two decimals).
- **Password/PIN credentials and sessions:** bcrypt hashing (cost 10), HS256 JWT sessions with
  `sessions` rows and 12-hour default TTL, persisted `jwt-secret` file (0600) or `JWT_SECRET`
  override, token expiry/tamper rejection, logout revocation, and session revocation on password
  change/deactivation.
- **Setup and auth API:** `GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login`,
  `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/quick-switch/users`,
  `POST /api/auth/quick-switch`, `PUT /api/auth/master-pin`, and
  `POST /api/auth/master-pin/verify`. Responses include effective permissions; login/quick
  switch/master PIN verification are rate-limited.
- **Roles/permissions (`shared/permissions.ts`):** owner, manager, cashier, server, chef matrix;
  auth/permission middleware on protected routes; unauthorized requests return `401`/`403` in the
  standard error envelope. Layout/route permissions are also returned to the UI for navigation
  filtering.
- **Users and audit API/UI:** `GET/POST /api/users`, `PATCH /api/users/:id` (create/update
  validations, duplicate username guard, last-owner protection, self-deactivation guard, session
  revocation); `GET /api/audit` with `limit`/`beforeId` validation and newest-first events.
  Audit events recorded for setup, login success/failure, logout, quick switch, master PIN
  changes/verification, user creation/updates, and settings updates.
- **Frontend auth flow:** `AuthGuard` + persistent auth store (`sevenaseb:auth`, bearer token
  attached by the API client), `/setup` wizard, `/login` password + PIN quick-switch screen,
  localized auth messages, permission-filtered sidebar navigation, user/role/logout card, and
  role-aware `/settings` (owner can save settings and master PIN; manager read-only), `/staff`
  (owner can add/update roles/active; manager read-only), and `/audit` log views.
- **Docs/config:** `.env.example` documents `JWT_SECRET` and `SEVENASEB_DATA_DIR`; README/AGENTS
  updated with auth/roles/audit conventions.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **61 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- Backend tests cover setup/already-setup, validation issues, login success/failure, token
  tamper/expiry/alternate-secret rejection, logout invalidation, quick switch PIN checks, master PIN
  setup/verify, permissions matrix, owner/manager/cashier route enforcement, user creation/update,
  session revocation on password change/deactivation, last-owner and self-deactivation guards,
  audit event contents/operation IDs, audit pagination/query validation, JWT secret storage/env
  behavior, production Phase 2 → Phase 3 upgrade with backup, and settings API auth.
- Electron CDP E2E flow on an isolated temp data dir passed with no console/runtime errors:
  first launch → `/setup` → submit wizard → `/login` password login as owner → `/staff` create
  cashier → `/settings` update store name and save master PIN → `/audit` shows setup/login/user/
  settings/master-PIN events → logout → quick-switch login as cashier with PIN → permission-filtered
  sidebar (no settings/staff/audit) → direct `/settings` shows forbidden state.
- Screenshots inspected for setup, login, staff, settings (owner + saved master PIN), audit log,
  and cashier forbidden settings state.

## Phase 4 — Catalog

Status: **Complete**

Delivered:

- **Migration `0003-catalog`:** `categories`, `products`, `product_variants`, `addon_groups`,
  `addons`, and `product_addon_groups` with checks/indexes and FK cascades (`category` deletion
  nulls product category; product/group deletion cascades). Phase 2/3 databases upgrade through
  the migration runner with pre-migration backups.
- **Data paths:** `DataPaths.mediaDir` (`<dataDir>/media`), created on database open; Pos server
  receives `mediaDir`, serves `/media` via Express static with security headers, and Electron/
  `dev:server` pass the data-dir media path.
- **Validation (`shared/catalog.ts`, `shared/csv.ts`):** category, product, variant, add-on group,
  add-on, product-list query, add-on group assignment, and image data URL parsers with field-level
  issues; RFC 4180-style CSV parser/serializer with BOM, quoted commas/quotes/newlines, and import
  body validation.
- **Catalog services (`main/services/catalog/`):**
  - Categories CRUD with unique-name guard (`category_name_taken`) and audit.
  - Add-on group/add-on CRUD with selection bounds validation, unique group names, cascade
    behavior, and audit.
  - Product CRUD with category validation, variants CRUD, add-on group assignment, search/filter
    (`search`, `categoryId`, `active`), and audit.
  - Image pipeline via `sharp`: accept PNG/JPEG/WebP data URLs up to 5 MB, auto-rotate, resize
    inside 800×800, convert to WebP, store under `media/products/<uuid>.webp`, delete/replace old
    files, and remove files on product deletion.
  - CSV export/import for categories, add-on groups (with nested add-ons JSON), and products (with
    variants/add-on group names JSON). Imports validate the whole file with row-numbered issues
    before a transaction; categories/groups upsert by name, products insert with resolved
    references, and audit records `catalog.*_imported`.
- **Catalog API (`/api/catalog`):** category, add-on group/add-on, product, variant, add-on-group
  assignment, image, and CSV endpoints. Reads/exports require `catalog.view`; mutations/imports
  require `catalog.manage` (owner/manager). Validation/service errors use the standard envelope.
- **Catalog UI (`frontend/src/components/catalog/` + `/products`):** tabs for Products, Categories,
  and Add-ons; create/edit/delete categories and groups; add-on create/edit/toggle/delete;
  product create/edit/delete, search/category/status filters, variant add/toggle/delete, add-on
  group checkboxes, image upload/remove with preview, and CSV export/import buttons. Sidebar nav
  is permission-filtered and now labels `/products` as Catalog.
- **Docs:** README/AGENTS updated with catalog schema, API, media storage, CSV format, and UI.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **70 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- Backend tests cover validation/CSV parser behavior, category/add-on group/add-on CRUD and audit,
  product/variant/add-on assignment/filter/delete behavior, `catalog.view` vs `catalog.manage`
  enforcement, image processing/serving/replacement/removal/cleanup, and CSV round-trip equality
  across a fresh database plus invalid-file rejection without partial writes.
- Fresh, Phase 2 upgrade, and backup/restore migration tests updated for schema version 3
  (`0003-catalog`).
- Electron CDP E2E on an isolated temp data dir passed with no console/runtime errors: setup and
  owner login → Catalog → create category via UI → create add-on group/add-on via UI → create
  product with category via UI → edit product, upload PNG image (rendered from `/media/products/`),
  add variant, toggle add-on group, update price → search filter → verify product row image/price.
- Screenshots inspected for products list, product edit dialog with image/variant/group, add-on
  groups, and categories views.

## Phase 5 — Pricing and order engine

Status: **Complete**

Delivered:

- **Money helpers (`shared/money.ts`):** two-decimal percent → integer basis points (half-up) and
  `calculateBasisPoints` integer arithmetic with validation.
- **Pure pricing engine (`shared/pricing.ts`):** validates line/add-on quantities and prices;
  computes line base, add-ons (`addon price × addon qty × line qty`), subtotal, fixed/percent order
  discount (fixed capped at subtotal), fixed/percent charges (taxable flag), flat-rate tax on
  discounted subtotal + taxable charges, and total. All percentage calculations round half-up once
  at order level; integers only in minor units; explicit `PricingError` for invalid invariants.
- **Order validation (`shared/orders.ts`):** order types (`dine_in`, `takeaway`, `delivery`),
  statuses (`open`, `held`, `completed`, `cancelled`), public order/order-item/charge/status-history
  shapes, and strict input parsers that reject unknown fields (including client-supplied prices and
  totals), validate discounts/charges, quantities, add-ons, cancellation reason, and list filters.
- **Migration `0004-orders`:** `orders`, `order_items`, `order_item_addons`, `order_charges`, and
  `order_status_history`; catalog references use `ON DELETE SET NULL`, order child tables cascade,
  totals/tax snapshot columns, unique positive `order_number`, indexes for status/type and child
  lookups. Phase 2/3/4 databases upgrade through the migration runner with pre-migration backups.
- **Order service (`main/services/orders/order-service.ts`):**
  - Order creation snapshots tax enabled/rate from current settings and allocates sequential
    `orderNumber` in a transaction; initial `open` status history recorded.
  - Server-side catalog resolution for products/variants/add-ons: active checks, variant belongs to
    product, add-on group assigned to product; names/prices are snapshotted on order items/add-ons.
  - Authoritative totals recomputed via `priceOrder` inside every mutation transaction.
  - Order-level update (type, notes, discount, charges) only on `open` orders; item add/update/remove
    only on `open` orders; held orders must be resumed before editing.
  - Lifecycle transitions: `open → held` (hold), `held → open` (resume), `open|held → cancelled`
    (cancel with optional reason); `completed` reserved for Phase 6 payment; invalid transitions
    return `invalid_order_state`, edits on non-open orders return `order_not_editable`.
  - Status history rows record from/to status, actor user ID, optional note, timestamp; all
    mutations record audit events (`order.created`, `order.updated`, `order.item_added`,
    `order.item_updated`, `order.item_removed`, `order.held`, `order.resumed`, `order.cancelled`).
  - List queries support `status`/`orderType` filters, return newest-first summaries with itemCount.
- **Orders API (`main/routes/orders.ts`):** `/api/orders` GET list/create, `/:id` GET/PATCH,
  `/:id/items` POST, `/:id/items/:itemId` PATCH/DELETE, `/:id/hold`, `/:id/resume`, `/:id/cancel`;
  `orders.view` reads and `orders.manage` mutations via existing permission middleware.
- **Docs:** README/AGENTS updated with pricing rules, lifecycle, API, snapshots, and tamper
  rejection behavior.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **81 tests**, backend build,
  frontend static build with 0 `MISSING_MESSAGE` entries (UI files unchanged in this phase).
- Pure pricing tests cover percent/basis-point conversion, empty/line/add-on totals, fixed and
  percent discounts + fixed cap, taxable/non-taxable charges, tax rounding, disabled tax, and
  invalid-input rejection.
- Order validation tests cover defaults, field normalization, discount/charge shapes, quantities,
  duplicate add-ons, cancellation reason, list filters, and rejection of client price/total fields.
- Order API tests cover order creation/status history/tax snapshot, add/update/remove items,
  variant/add-on catalog validation, discounts/charges recomputation, catalog price snapshot
  immunity, tampered price/total rejection without mutation, hold/resume/cancel transitions and
  edit guards, list filters, settings tax-rate changes not affecting existing orders, new-order
  tax snapshot, chef view-only vs cashier manage permissions, anonymous 401, and order audit events.
- Migration tests updated for schema version 4 and latest-schema fresh/upgrade/backup paths.

## Phase 6 — POS and checkout

Status: **Complete**

Delivered:

- **Payments validation (`shared/payments.ts`):** payment-method create/update parsers (name, kind
  `cash|card|custom`, active, sort order), payment input parser (method, optional amount, optional
  cash tender, reference; rejects unknown fields and tenders below the amount), refund parser
  (method, amount, optional reason), and pure `derivePaymentStatus` mapping paid/refunded totals
  and order status to `unpaid|partial|paid|partially_refunded|refunded`.
- **Migration `0005-payments`:** `payment_methods` (unique NOCASE name, kind, active, sort order)
  seeded with Cash (cash) and Card (card); `order_payments` (order cascade, method FK SET NULL,
  snapshotted method name/kind, amount/tendered/change with `tendered = amount + change` check,
  reference, actor, timestamp); `order_refunds` (order cascade, method FK SET NULL, snapshot,
  amount, reason, actor, timestamp). Order public shapes now expose payments, refunds, amount paid/
  refunded, balance, and payment status; list summaries expose aggregates and payment status.
  Schema tests upgraded to version 5.
- **Order service updates:** active add-on groups now enforce required/min/max selection bounds on
  item add and add-on updates; order totals/derivation include payment aggregates and balance.
  Net payments (`payments − refunds > 0`) lock item/order edits, hold, and cancel with
  `409 order_has_payments` while still allowing checkout payment completion.
- **Payment methods service/API (`main/services/payments/`, `/api/payment-methods`):**
  list sorted by sort order/name (`orders.view`); create/update/delete (`settings.manage`),
  case-insensitive name uniqueness (`payment_method_name_taken`), not-found errors, audit
  `payment_method.created|updated|deleted`; delete preserves payment/refund snapshots.
- **Checkout/payment service/API (`main/services/orders/payment-service.ts`):**
  - `POST /api/orders/:id/payments` supports multiple payments per order (split/multi-tender),
    full or partial amounts, cash tendered with change calculation, and method snapshotting.
    Payments/complete/refunds require `orders.manage`; inactive/unknown methods return
    `validation_error` on `methodId`. Payments are rejected unless the order is `open` and has a
    balance; amounts over balance return `409 payment_exceeds_balance`. When net paid reaches the
    total, the order automatically becomes `completed` with status history and audit
    `order.completed`; otherwise it stays open with `order.payment_recorded`.
  - `POST /api/orders/:id/complete` completes zero-balance open orders with at least one item
    (`order_empty` / `order_has_balance` / `order_not_payable` guards).
  - `POST /api/orders/:id/refunds` records partial/full refunds up to net paid on `completed` or
    `open` orders (`refund_exceeds_paid`, `order_not_refundable`), updating payment status and
    restoring editability on open orders when net paid returns to zero; audit `order.refunded`.
- **Store profile (`GET /api/store/profile`, `/api/store`):** any authenticated user can read
  display-safe store name/currency/locale/timezone/tax display fields, avoiding `settings.view`
  coupling for cashiers/servers/chefs.
- **Frontend data layer:** `orders-api.ts` (typed order/payment/refund shapes and API client),
  `payments-api.ts` (payment method client), `store-api.ts`, `amount.ts` (minor-unit/percent input
  parsing/formatting, date-time formatting), and `use-order-error.ts` (localized error mapping).
- **POS screen (`/pos`, `components/pos/`):**
  - Loads store profile, catalog products/categories/add-on groups, and payment methods; product
    grid with search, active category chips, images/placeholders, prices; locked while cart has
    net payments.
  - Real order state: tapping a simple product creates/reuses the open order and adds an item;
    products with variants or active add-ons open the item dialog. Item dialog supports variant
    selection, add-on groups with required/min/max rules, per-add-on quantities, item notes, and
    add/edit modes; server validation errors shown inline.
  - Cart panel: order number/status badge, order type toggle, line items with quantity steppers,
    edit/remove, notes save, totals (subtotal, discount, charges, tax rate, total, paid/balance),
    partially-paid notice, hold/new order/adjust/cancel actions, checkout button; cart items scroll
    while totals/actions stay visible on desktop.
  - Adjustments dialog edits percent/fixed discount and arbitrary fixed/percent taxable charges
    with validation; client totals refresh from server responses.
  - Open-orders dialog lists open/held orders and opens/resumes them; cancel dialog captures an
    optional reason.
  - Checkout dialog: total/paid/balance summary, recorded payments list, active method picker,
    amount (prefilled balance, editable for split), cash tendered with live change preview,
    optional reference, validation errors, zero-total completion, and completed-order summary with
    start-new-order action.
- **Orders page (`/orders`, `components/orders/`):** status/type filters, refresh, orders table
  (order number, type, order/payment status badges, item count, total, created time), detail dialog
  with items/add-ons/notes, totals, payments (change/reference), refunds, chronological status
  history, and permission-aware hold/resume/cancel/zero-total complete/refund dialogs with inline
  validation (refund amount bounds, active method required). Chef can view details read-only.
- **Payment methods settings (`components/settings/PaymentMethodsPanel.tsx`):** placed on
  `/settings`; read-only list for managers, owner add/edit name/kind/order, activate/deactivate,
  and delete with confirmation.
- **Navigation and copy:** `/pos` and `/orders` added to `IMPLEMENTED_SLUGS`; overview/phase copy
  and Arabic/English translations updated; status/payment/type labels shared via `orderLabels`.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **93 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- New backend tests: payment/refund/payment-method validation and payment-status derivation
  (4); add-on required/min/max enforcement on item add/update (1); payment methods CRUD,
  case-insensitive uniqueness, permissions, inactive method rejection, snapshot preservation on
  delete, order summary payment fields, chef vs cashier route permissions, audit actions (3);
  store profile access for non-settings roles and settings reflection (1). Existing order/pricing/
  migration tests remain green.
- New frontend tests: amount/percent parsing and formatting helpers; orders, payment-method, and
  store-profile API client paths/methods/payloads; navigation placeholder updates (3).
- Electron CDP E2E on an isolated temp data dir (Arabic RTL, tax 14%) passed with no console or
  runtime errors: setup/login → seeded catalog → POS category filter, simple product add, variant/
  add-on quantities/notes, order totals/type/notes, percent discount + taxable fixed charge,
  hold → open-orders resume, cash checkout with change, split card + cash checkout with reference,
  zero-total completion, open-order cancel from orders page, status filter, detail review, refund
  validation + partial refund, payment-method add/rename in settings, mobile 390px no-overflow
  check, and button accessibility naming. Screenshots inspected for POS empty/cart/item dialog/
  adjustments/open orders/checkout states, orders list/filter/detail/cancelled/refunded, settings
  payment methods, and mobile POS.

## Phase 7 — Tables, KDS, and waiter app

Status: **Complete**

Delivered:

- **Migration `0006-tables-kitchen`:** `floors` and `dining_tables` (cascade floor delete, unique
  NOCASE floor names, unique case-insensitive table name per floor, seats 0–99, sort order,
  active flag); `orders.table_id` FK `ON DELETE SET NULL` plus a partial unique index enforcing one
  active (`open`/`held`) order per table; `order_items.kitchen_status`
  (`pending|preparing|ready|served`) and `kitchen_updated_at`; legacy completed/cancelled items
  backfilled as `served`, open items remain `pending`. Schema tests updated to version 6.
- **Shared validation:** `shared/tables.ts` floor/table create/update parsers; `shared/orders.ts`
  extended with `tableId` on order create/update parsers, `tableId/tableName` on public order and
  summary shapes, `kitchenStatus` on order items, and `KITCHEN_ITEM_STATUSES`; `shared/kitchen.ts`
  bulk kitchen item update parser with unique item ids and strict unknown-field rejection.
- **Tables service/API (`/api/tables`):** floor/table CRUD with case-insensitive uniqueness,
  floor existence checks, audit `floor.*`/`table.*`, active-order guards (`table_has_active_orders`,
  `floor_has_active_orders`), derived table status and active-order summary, and table-cascade
  behavior. Reads require `tables.view`; mutations require `tables.manage`.
- **Order table integration:** dine-in-only table assignment, active-table validation, single
  active order per table (`409 table_occupied`), automatic table clear when changing order type
  away from dine-in, table changes on open orders, `tableId/tableName` in order detail/list
  responses, and active-order/table release when orders complete or cancel.
- **Kitchen service/API (`/api/kitchen`):** `GET /tickets` returns open and paid (`completed`)
  orders with unserved items ordered oldest first, including table/type/notes, paid flag and item
  details/statuses. `PATCH /tickets/:orderId/items` updates one or many items atomically with
  ownership and state validation (`order_not_in_kitchen` for held/cancelled), timestamping and
  auditing `kitchen.item_status_changed`. Tickets disappear when all items are served or orders
  leave active/paid states; newly added items reappear as `pending`.
- **Multi-service backend:** `main/kds-server.ts` and `main/server-app.ts` now accept database/JWT
  options and mount scoped authenticated APIs:
  - KDS: `/api/auth`, `/api/kitchen`, `/api/store`.
  - Server App: `/api/auth`, `/api/tables`, `/api/orders`, `/api/catalog`, `/api/store`, `/media`.
  POS server mounts `/api/tables` and `/api/kitchen` as well. `dev-server.js` and Electron main pass
  one shared database/JWT secret; Electron starts all three services, logs auxiliary startup
  failures without blocking POS, and closes all servers on shutdown. Tokens and sessions work
  across services because they share the database and JWT secret.
- **Frontend API/data layer:** `tables-api.ts` and `kitchen-api.ts` clients; `orders-api.ts` updated
  for table fields and kitchen statuses; `use-order-error` mappings and shared
  `KitchenStatusBadge`/`TableStatusBadge`; Arabic/English messages for services, tables, KDS, and
  waiter app.
- **Tables page (`/tables`, `components/tables/`):** floors and tables grouped by floor, floor and
  table create/edit/delete dialogs with validation, active/inactive table handling, derived table
  status and active-order display, start-order action (creates dine-in order and opens POS with
  `?order=<id>`), open-order handoff to POS, refresh, read-only cashier view, and permission-based
  controls.
- **POS integration:** table selector in the cart for dine-in orders (active tables with floor
  names), server errors surfaced locally, and `?order=<id>` loading that resumes held orders or
  opens active orders for table handoff. Orders page shows table names in the list and detail and
  per-item kitchen status badges.
- **KDS standalone app (`/kds`, `components/kds/`, `components/service/`):** shared service login
  gate and header (brand, user/role, preferences, logout); kitchen permission check; 3-column board
  (new/preparing/ready) with counts, paid badges, elapsed minutes, order notes, item variant/
  add-ons/notes, per-item next-status actions, ticket-level start/ready/serve actions, manual
  refresh, 5-second polling with stale-response guards, and error/loading/empty states.
- **Waiter app (`/server`, `components/waiter/`):** shared service login gate/header; table picker
  grouped by floor showing occupancy/active orders; selecting an available table creates a dine-in
  order, selecting an occupied/held table loads or resumes it; menu search/category filters with
  product cards; shared item customization dialog; item quantity/edit/remove; server totals;
  hold and cancel (with optional reason) actions; return-to-tables with table refresh.
- **Docs:** README/AGENTS/progress/decisions updated with schema, table rules, kitchen semantics,
  multi-service architecture, UI flows, and permissions.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **103 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- New backend tests: table/floor parser validation and kitchen update parser validation (2);
  tables API CRUD, permissions, uniqueness, delete/deactivation guards, occupancy across
  open/held/completed/cancelled orders, table moves/type clearing, order summary table fields,
  cross-service KDS/Server App session sharing and scoped route/media checks (3); kitchen ticket
  lifecycle across held/paid/served states, bulk updates, audit payloads, permissions, invalid
  states/ownership/payloads (3); migration upgrade from schema 5 verifying historical item
  backfill and new columns (included); schema version tests updated to 6; frontend client tests
  for tables/kitchen APIs (2) and navigation placeholder updates.
- Electron CDP E2E on an isolated temp data dir (Arabic RTL) passed with no console/runtime errors:
  setup/login → `/tables` floor/table creation → POS add variant/add-on item, switch to dine-in,
  assign table, open order from tables page → KDS login as chef, start/ready kitchen transitions →
  waiter app login as server, open table, add items, hold/resume → KDS board with paid/open tickets
  → POS `?order=` checkout completes paid ticket, KDS keeps paid ticket until served → serve all
  tickets through KDS → waiter cancel flow on another table → KDS 390px mobile no-overflow check →
  final table status assertions. Screenshots inspected for tables admin/occupied states, POS table
  selector, KDS new/preparing/ready/board/paid/empty/mobile, waiter tables/order views.

## Phase 8 — Customers, loyalty, and coupons

Status: **Complete**

Delivered:

- **Migration `0007-customers`:** `customers` (normalized unique phone, email/notes, active,
  loyalty points), `coupons` (unique case-insensitive code, fixed/percent discount, min subtotal,
  optional max uses, active), `customer_loyalty_entries` (signed points, reason, order link, actor,
  timestamp); orders gain `customer_id`, `coupon_id`/`coupon_code`, and
  `loyalty_points_awarded`. Schema tests updated to version 7.
- **Shared validation (`shared/customers.ts`):** phone/coupon-code normalization, customer
  create/update/list-query parsers, loyalty adjustment parser, coupon create/replace parser
  (conditional fixed/percent adjustment), and apply-coupon parser with strict unknown-key
  rejection; order create/update parsers extended with `customerId`; order/item shapes extended
  with customer and coupon fields; new `coupons.manage` permission added to the matrix
  (owner/manager only).
- **Customers service/API (`/api/customers`):** list with search/active filters and lifetime
  completed-order count/spend/last-order stats, detail with loyalty ledger, create/update/delete
  with unique-phone guard and orders-in-history delete guard, and `POST /:id/loyalty` adjustments
  with negative-balance guard. All reads/mutations permission-gated and audited (`customer.*`).
- **Loyalty service:** awards `floor(total / 100)` points once on payment completion or zero-total
  completion for orders with a customer, records ledger entries with order number reason and actor,
  updates the stored balance atomically inside the completion transaction, and writes
  `customer.loyalty_earned` / `customer.loyalty_adjusted` audit events. Refunds do not reverse
  points; zero totals earn nothing.
- **Coupons service/API (`/api/coupons`, order coupon endpoints):** coupon CRUD with computed
  open/held/completed usage counts (`GET` customers.view; mutations `coupons.manage`);
  `POST/DELETE /api/orders/:id/coupon` with editable/payment-lock guard, active/min-subtotal/
  usage-limit/duplicate validations, discount-column snapshot, totals recalculation, manual
  discount conflict guard (`409 coupon_applied`), coupon switching, and snapshot preservation after
  coupon deletion. Audit events cover coupon CRUD and order coupon apply/remove.
- **Order integration:** customer/coupon fields in order details and summaries; `customerId` create/
  update validation against active customers (unchanged existing attachment tolerated on unrelated
  edits, clearing allowed); coupons act as order discounts (fixed/percent) with existing pricing/
  tax/refund rules; payment completion awards loyalty points.
- **Frontend API/data layer:** `customers-api.ts`, `coupons-api.ts`, order coupon methods and new
  order fields; error mappings and Arabic/English messages for customer/coupon errors and the
  `customersPage` namespace.
- **Customers UI (`/customers`, `components/customers/`):** Customers/Coupons tabs; customer list
  with search/status filter, points/orders/spend/status columns, create/edit dialogs, delete with
  guard error toast, and detail dialog with stats, loyalty balance/rule/history (localized order
  rewards), and guarded point adjustment form; coupon list with discount/minimum/usage/status and
  owner/manager create/edit dialogs; read-only views for roles without manage permissions.
- **POS/waiter/orders integration:** POS cart and waiter order panel customer selectors (active
  customers plus current inactive attachment); POS adjustments dialog coupon apply/remove with
  localized errors, coupon lock notice for manual discounts, and payload that preserves applied
  coupons while saving charges; orders list/detail show customer and coupon details.
- **Docs:** README/AGENTS/progress/decisions updated for schema, loyalty, coupon rules, permissions,
  and UI.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **112 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- New backend tests: customer/loyalty/coupon parser validation (2); customer CRUD/permissions/
  normalization/uniqueness/search/delete guard/audit and order customer attach/deactivation
  behavior (2); loyalty earning on paid and zero-total completion, ledger/audit contents, manual
  adjustments and insufficient-balance guards, refund non-reversal (1); coupon CRUD/permissions/
  validation/usage listing and order apply/switch/remove/limits/min-subtotal/conflict/snapshot/
  held-state behavior (2); permissions matrix updated for `coupons.manage`.
- New frontend tests for customers/coupons API clients and order coupon endpoints (2); navigation
  placeholder tests updated; existing kitchen migration test pinned to schema 6 slice.
- Electron CDP E2E on an isolated temp data dir (Arabic RTL) passed with no console/runtime errors:
  setup/login → create customer via `/customers` UI (normalized phone) → create fixed coupon via
  Coupons tab → POS order with customer select, invalid coupon error, valid coupon apply, charges
  save, cash checkout completing at discounted total → customer detail shows earned points/history,
  manual +5 bonus and guarded overdraw error then -5 redemption → coupon uses count → customer edit
  and delete-guard error toast → orders list/detail customer + coupon display → mobile customers
  page no-overflow check. Screenshots inspected for customers list, coupons, POS coupon dialog/cart,
  customer detail/loyalty, order detail, and mobile customers.

## Phase 9 — Reports

Status: **Complete**

Delivered:

- **Migration `0008-reports`:** adds reporting indexes on completed orders' `completed_at`
  (partial index), `order_payments(created_at)`, and `order_refunds(created_at)`. No new tables;
  schema version 8 tests updated.
- **Shared report contracts (`shared/reports.ts`):** sales report types (summary, order type,
  payment method, daily, top products) plus pure calendar utilities (strict `YYYY-MM-DD`
  validation, day arithmetic/listing, minor-to-major formatting), a timezone-aware zoned calendar
  (Intl-based local date keys and DST-aware local-midnight UTC resolution), range resolution
  (optional inclusive dates defaulting to the last 7 days in store timezone, `from > to` and
  366-day guards with field-level validation issues, UTC start/end boundaries and zero-fill days),
  and CSV report generation (sections for metadata, summary, sales by day, order types, payment
  methods, top products; RFC 4180 escaping; `sales-report-<from>-to-<to>.csv` filename).
- **Reports service/API (`/api/reports`):** `GET /sales` and `GET /sales/export` gated by
  `reports.view`. Aggregates completed orders by `completed_at` within the UTC range for summary
  totals (orders, items sold, subtotal, discounts, charges, tax, sales, average order) and order
  type; refunds by `order_refunds.created_at` for refund count/amount and net sales; payment
  methods via a snapshot `method_name`/`method_kind` union query sorted by net; zero-filled daily
  rows bucketed in the store timezone; top 10 product/variant rows by item revenue including
  add-ons. Route mounted on the POS server only.
- **Frontend data layer:** `reports-api.ts` (`getSales`, `exportSales` with query encoding) and
  `report-dates.ts` helpers (date key validation, day arithmetic/count, timezone local date key,
  preset range resolution, localized date labels). Arabic and English `reportsPage` messages,
  Phase 9 badge/overview copy, removal of the reports placeholder section.
- **Reports UI (`/reports`, `components/reports/`):** permission-gated screen with refresh and CSV
  export actions; range bar with Today/Last 7 days/Last 30 days/This month presets, timezone
  label, custom from/to date inputs and apply button, and inline validation messages; summary
  cards (sales, net sales, average order, refunds) plus items sold/discounts/charges/tax strip;
  daily bar chart with date range labels and scrollable daily table; order type, payment method,
  and top products tables with empty states; request-id stale-response guard, loading opacity,
  error alert with retry; export calls the API for the applied range and downloads via
  `downloadTextFile` with toast feedback.
- **Navigation:** `/reports` added to `IMPLEMENTED_SLUGS`; only `/inventory` remains a placeholder.
- **Docs:** README/AGENTS/progress/decisions updated with report semantics, timezone/date rules,
  CSV format, permissions, and UI.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **120 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- New backend tests: calendar/zoned-calendar DST boundary tests, range defaults/validation
  (invalid dates, reversed ranges, 366-day boundary), and CSV formatting/escaping (4);
  reports API permissions (owner/manager allowed, cashier/chef forbidden, anonymous 401),
  range validation errors, default range, aggregation across completed orders/refunds/payments
  with timezone boundaries (midnight inclusion/exclusion), order type/payment method/daily/top
  product breakdowns, zero-refund net behavior, empty ranges, and CSV export contents (2).
  Schema version tests updated for migration 8.
- New frontend tests for reports API client paths/queries/exports and report date helpers/presets
  (2); navigation placeholder expectations updated for implemented reports.
- Electron CDP E2E on an isolated temp data dir (Arabic RTL, 10% tax) passed with no console or
  runtime errors: seeded API catalog/orders with variant + add-on, fixed discount, taxable charge,
  split tender, refund, and a completed order moved to yesterday via a direct SQLite helper;
  `/reports` default Last 7 days summary/breakdowns/chart/table assertions; CSV export capture for
  both weekly and Today ranges; Today preset and custom past-range zero states; client-side
  reversed/over-limit range messages; preset restore + refresh; English locale switch and return
  to Arabic; mobile 390px layout viewport/no-overflow check. Screenshots inspected for weekly,
  today, breakdowns, empty state, English, and mobile reports.

## Phase 10 — Inventory, recipes, and suppliers

Status: **Complete**

Delivered:

- **Migration `0009-inventory`:** adds `suppliers` (unique case-insensitive name, contact fields,
  notes, active), `inventory_items` (unique case-insensitive name, unit, optional supplier FK
  `ON DELETE SET NULL`, `stock_milli`, `reorder_level_milli`, active, notes),
  `inventory_movements` (`opening|purchase|adjustment|waste|usage`, signed
  `quantity_delta_milli`, note, optional order link `ON DELETE SET NULL`, actor, timestamp), and
  `product_recipe_items` (product/item FKs with cascade, positive quantity, unique pair) with
  supporting indexes. Schema version tests updated to 9.
- **Shared validation (`shared/inventory.ts`):** supplier create/update/list-query parsers,
  inventory item create/update/list parsers (opening stock create-only, strict unknown-field
  rejection, supplier id null handling), manual movement parser (`purchase`/`waste` positive,
  `adjustment` signed non-zero, required reasons for waste/adjustments), movement list query
  parser (`itemId`, `type`, `limit` 1-200 default 50), recipe full-replace parser (up to 50
  unique items with positive quantities; an empty array clears), and `deriveStockStatus` (`out`
  ≤ 0, `low` when reorder level > 0 and stock ≤ reorder level, else `ok`). Constants define
  movement types, limits, and quantity caps.
- **Suppliers service/API (`/api/inventory/suppliers`):** list with search/active filters and
  linked item counts, create/update/delete with case-insensitive unique names
  (`supplier_name_taken`), audit `supplier.created|updated|deleted`, supplier deletion clearing
  item links via FK.
- **Inventory items service/API (`/api/inventory/items`):** list/get/create/update/delete; item
  creation records optional positive opening stock as an `opening` movement; supplier assignment
  requires an active supplier (unchanged inactive supplier tolerated on unrelated edits); delete
  blocked with `409 inventory_item_in_use` when movements or recipes exist; item responses include
  supplier name and derived stock status; audit `inventory.item_created|updated|deleted`.
- **Movements service/API (`/api/inventory/items/:id/movements`, `/api/inventory/movements`):**
  manual purchase/waste/adjustment movements update stock transactionally, reject results below
  zero with `409 insufficient_stock`, insert ledger rows, and audit
  `inventory.movement_recorded`; movement list endpoint supports item/type/limit filters newest
  first with item name/unit.
- **Recipes service/API (`/api/inventory/recipes`):** list products with recipe lines; `PUT
  /recipes/:productId` validates product and inventory item existence, replaces all lines in one
  transaction (empty clears), and audits `inventory.recipe_updated`.
- **Order completion consumption (`main/services/inventory/consumption-service.ts`):** called from
  both payment completion and zero-total completion in `payment-service.ts`; joins order items to
  recipe lines, multiplies recipe quantity by item quantity, aggregates per inventory item,
  deducts stock (allowing negative usage), inserts `usage` movements with order id/`Order #N`
  note, and records audit `inventory.usage_recorded`. Open/partial orders consume nothing;
  refunds do not restock.
- **Frontend data layer:** `inventory-api.ts` typed client (suppliers, items, movements,
  recipes), `inventory-format.ts` milli quantity parsing/formatting helpers, and
  `use-inventory-error.ts` mapping all inventory error codes and validation fields (supplier and
  recipe item references). Arabic/English `inventoryPage` and `inventoryErrors` namespaces;
  Phase 10 shell/overview copy.
- **Inventory UI (`/inventory`, `components/inventory/`):** permission-gated screen (chef
  read-only hint). Tabs for Items, Recipes, Movements, and Suppliers inside the shared
  `inventory.view` shell. Items: active/low/out summary cards, search + stock-status filter,
  create/edit dialog with opening stock on create, movement dialog (item, type with contextual
  hints, quantity, current stock, note), per-item history dialog with stock/reorder/status summary
  and localized ledger notes. Recipes: recipe table with ingredient badges, add/edit dialog with
  dynamic ingredient rows and confirmed clear action. Movements: recent 200 movements table with
  type filter and localized usage notes. Suppliers: search/status filter, contact columns, linked
  item counts, create/edit/delete dialogs. Request-id stale-response guards on data and movement
  loads, refresh/retry handling, and toast feedback.
- **Placeholder retirement:** all sidebar modules are now implemented, so the `[...slug]`
  placeholder route, `SectionPlaceholder` component, `PLACEHOLDER_SLUGS`/`IMPLEMENTED_SLUGS`
  navigation scaffolding, `sections` translations, and overview upcoming-modules section were
  removed; the overview page now consists of the hero and feature cards.
- **Docs:** README/AGENTS/progress/decisions updated for inventory schema, quantity/movement
  semantics, recipe consumption, permissions, UI, and placeholder removal.

Verification:

- `npm run verify` passes: format check, lint, both TypeScript checks, **130 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- New backend tests: supplier/item/movement/list/recipe parser validation and stock status
  derivation (4); supplier and item CRUD, permissions, validation, name uniqueness, inactive
  supplier handling, opening movements, delete guard, audit events (1); movement semantics
  (purchase/waste/adjustment), insufficient-stock guard, type/note validation, query filters/
  limits, permissions (1); recipes full replace/validation, item-in-use guard, consumption on
  paid completion (partial payments consume nothing), refund non-restock, zero-total completion
  consumption, recipe clearing, usage movement/audit contents (1). Schema version tests updated
  for migration 9.
- New frontend tests for inventory API client paths/queries/bodies and quantity helpers (3);
  navigation tests updated for removed placeholder scaffolding.
- Electron CDP E2E on an isolated temp data dir (Arabic RTL) passed with no console or runtime
  errors: setup/login → `/inventory` empty state → supplier create/edit via UI → item create
  validation error then four items (ok/low/out) with supplier selection → purchase, waste, and
  adjustment movements with insufficient-stock error path → recipe create/edit for Latte and
  add/clear for Tea → API sale completion consuming ingredients (coffee 1210 g ok, milk 50 ml low,
  sugar low, chocolate out) → refresh/status updates → item history dialog with opening/purchase/
  usage rows and localized `طلب #1` → movements tab usage filter → supplier item count and delete
  clearing item supplier → item delete guard toast → item edit dialog (no opening stock field) →
  English locale switch and back to Arabic → 390px mobile no-overflow check. Screenshots
  inspected for item list, supplier dialog, recipe dialog/list, item history, movements, English,
  and mobile.

## Release engineering — packaging, CI, and GitHub releases

Status: **Complete**

Delivered:

- **Repository hygiene (`.gitignore`):** replaced the inherited FloCafe ignore list with a
  7aseb-specific one covering `frontend/out/`, `frontend/.next/`, `*.tsbuildinfo`, `.data/`,
  `dist/`, `release/`, runtime DB/backup files, env files, test artifacts, and signing secrets
  while keeping `FloCafe/` and local agent folders ignored. `docs/` and `tests/` are no longer
  ignored. `frontend/out` is generated by builds and must be untracked in git by the owner
  (`git rm -r --cached frontend/out`) before pushing.
- **Packaging (`electron-builder.yml`, `package.json` scripts):** added `electron-builder` 26.x,
  `pack`/`dist:linux`/`dist:mac`/`dist:win` scripts, product metadata, and packaging config:
  Linux x64 AppImage + deb, macOS arm64/x64 dmg + zip, Windows x64 NSIS; `appId
  com.sevenaseb.pos`, `productName 7aseb`; `asar` with native-module `asarUnpack`
  (`better-sqlite3`, `sharp`, `@img`); `frontend/out` packaged via `extraResources` as
  `frontend-out`; generated app icons in `build/` from `assets/7-logo.png` (`icon.png`,
  `icon.icns`, `icon.ico`, `icons/*.png`).
- **Packaged runtime path:** `main/index.ts` now resolves the static UI from
  `process.resourcesPath/frontend-out` when `app.isPackaged` and keeps the repo path in dev.
- **Release asset verification (`scripts/release-assets.cjs`):** pure Node helper that creates
  per-platform checksum files for expected versioned artifacts, verifies all expected artifacts
  and hashes across platforms, rejects missing/tampered/unexpected files, and writes the combined
  `SHA256SUMS.txt`. New tests cover valid creation/verification and failure modes.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** push to `main`/PRs run `npm ci` (root and
  frontend) and `npm run verify` on Ubuntu with Node 24 and `xvfb-run`.
- **GitHub Actions release (`.github/workflows/release.yml`):** tag push (`[0-9]*`, must equal
  `package.json` version and existing tag) or `workflow_dispatch` with an existing tag →
  `prepare` (strict semver/version validation, draft release create/reuse with commit-generated
  notes and Full Changelog link, refuses empty notes/published releases) → `verify` (full
  `npm run verify`) → matrix `build` (Linux x64, macOS arm64 on `macos-latest`, macOS x64 on
  `macos-26-intel`, Windows x64; optional signing via `MAC_CERTS`/`WINDOWS_CERTS` secrets,
  unsigned-safe otherwise; expected artifacts + per-platform checksum files uploaded to the
  draft) → `verify-release` (download draft assets, verify every file/hash, create and upload
  `SHA256SUMS.txt`) → `publish-release` (PATCH draft published, prerelease for hyphenated
  versions, make_latest for stable; refuses already-published releases).
- **Docs:** README packaging/releases section, commands, layout, and status; AGENTS packaging
  conventions and `.gitignore` approval rule; decisions D-041.

Verification:

- `npm run verify` passes: format check, lint, both typechecks, **132 tests**, backend build,
  frontend static build with 18 pages and 0 `MISSING_MESSAGE` entries.
- `npm run pack` produced an unpacked macOS arm64 app; launching the packaged binary with a temp
  `SEVENASEB_DATA_DIR` and ports 3111–3113 served `/api/health`, `/api/auth/status`, and the UI
  title from the packaged `Resources/frontend-out` with fresh storage and migrations to v9.
- `CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --arm64 --publish never`
  produced `7aseb-0.1.0-mac-arm64.dmg` and `.zip`; `release-assets.cjs create` generated the
  matching platform checksum file.
- Release workflow exercised end-to-end with tag `0.1.0` (tag at `998b0ab`, workflow run
  `52207610571` via `workflow_dispatch` after fixes on `main`): `prepare` reused the draft,
  `verify` passed all 132 tests, matrix builds succeeded on Linux x64, macOS arm64
  (`macos-latest`), macOS x64 (`macos-26-intel`), and Windows x64, `verify-release` validated all 7
  artifacts and uploaded `SHA256SUMS.txt`, and `publish-release` published release `0.1.0` as
  Latest (unsigned; no signing secrets configured).
- Actual Linux artifact names are `7aseb-0.1.0-linux-x86_64.AppImage` and
  `7aseb-0.1.0-linux-amd64.deb` (electron-builder expands `${arch}` for AppImage/deb);
  `scripts/release-assets.cjs`, its tests, and README were aligned to those names. The publish
  job also reads the REST release field `draft` instead of GraphQL `isDraft`. Decision D-043.

## Developer workflow — Makefile and CI lockfile repair

Status: **Complete**

Delivered:

- **Makefile:** root `Makefile` (`make` / `make help`) with auto-detected local nvm Node path and
  targets for install/setup, rebuild-native, dev/run/start, dev-server/serve, dev-frontend,
  build/build-backend/build-frontend, verify, test (with optional `FILE=`), lint, format,
  format-check, typecheck, stop/clean-ports, clean, `reset-db`, `reset-data`, `pack`, and
  `dist-linux|dist-mac|dist-win`. Run targets pass `SEVENASEB_DATA_DIR=$(DATA_DIR)` (default
  `./.data`); `reset-db` stops ports then removes DB/WAL/SHM and `jwt-secret` (keeping
  media/backups); `reset-data` removes the entire data dir; both guard empty, `/`, and repo-root
  paths. `dev-server` builds the frontend before launching the three services.
- **CI lockfile repair:** regenerated `package-lock.json` from clean resolution (499 packages,
  restoring `@electron/windows-sign@1.2.2`, `cross-dirname`, `postject`, and transitive
  `fs-extra`/`commander` entries) so `npm ci` matches `package.json`.
- **Repo cleanup/sync:** fast-forwarded local `a7md/dev` to `main`, removed the duplicated
  FloCafe-era `.gitignore` block reintroduced by the merge (keeping the clean 7aseb ignore rules
  including `frontend/out/`, `*.tsbuildinfo`, `.data/`), and documented Makefile usage.
- **Docs:** README Makefile workflow section, AGENTS commands/layout/environment notes, decision
  D-042.

Verification:

- `make help`, `make info`, `make -n dev`, `make -n clean`, `make stop`, and
  `make test FILE=tests/release-assets.test.ts` pass; `make reset-db`/`make reset-data` verified
  on a temp `DATA_DIR` (db/wal/shm/jwt removed while media kept, full dir removed) and unsafe
  `DATA_DIR=<repo root>` rejected.
- Clean `npm ci` and `npm --prefix frontend ci` succeed from the regenerated lockfiles.
- `npm run verify` passes: format check, lint, both typechecks, **132 tests**, backend build,
  frontend static export (18 pages, 0 `MISSING_MESSAGE`).
- Pushed to `origin/main`; GitHub Actions `CI` runs now pass on Ubuntu/Node 24. Workflow
  actions were updated to `actions/checkout@v7` and `actions/setup-node@v7` to drop the Node 20
  runtime deprecation warning.

Next: none planned (awaiting direction for further phases).
