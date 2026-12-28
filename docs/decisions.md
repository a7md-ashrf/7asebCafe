# Decisions

## D-001 — Clean-room rewrite, FloCafe is reference only

Status: Accepted

7aseb is a new implementation. `FloCafe/` is read-only behavioral reference and is excluded from
all TypeScript, lint, format, test, build, and packaging scopes. No FloCafe source, tests,
migrations, copy, branding, stylesheets, or translations may be copied into the new app. This
keeps the new codebase original so the owner can apply their own license.

## D-002 — Two npm packages

Status: Accepted

The Electron/backend lives in the root package; the renderer lives in `frontend/` with its own
`package.json` and lockfile. Next.js builds a static export (`output: "export"`) and Express serves
it, so the renderer never needs a Node runtime in the packaged desktop app.

## D-003 — Git is owner-managed

Status: Accepted

Project commands and agents do not run git commands and do not edit or delete `.git`,
`.gitignore`, or `FloCafe/.git`. Source control is handled separately by the project owner.

## D-004 — Loopback-only service binding in early phases

Status: Accepted

All three Express services listen on `127.0.0.1` during the early phases. Binding to LAN
interfaces is deferred to the KDS and Server App phases, together with their authentication and
pairing rules.

## D-005 — Security headers and renderer isolation from day one

Status: Accepted

Electron windows use `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, a
minimal preload bridge, and navigation/window-open guards. Express sets a Content-Security-Policy
that allows the inline scripts Next.js static hydration requires, but forbids `unsafe-eval`,
plugins, framing, and non-local network connections.

## D-006 — Port configuration through environment

Status: Accepted

`PORT`, `KDS_PORT`, and `SERVER_APP_PORT` override the default ports `3001`, `3002`, and `3003`.
`.env` is loaded when present through Node's `process.loadEnvFile`; explicit environment variables
win. `.env.example` documents the supported keys.

## D-007 — Preferences, branding, and localization foundation

Status: Accepted

- Brand palette values come from `assets/styling/theme.css`; light/dark semantic tokens live in
  `frontend/src/app/globals.css`. Components use semantic classes instead of raw hex values.
- Theme (`light`/`dark`) and locale (`ar`/`en`) persist under `localStorage` key
  `sevenaseb:preferences`. A tiny pre-paint script applies `lang`, `dir`, and `.dark` before
  hydration; a `useSyncExternalStore` store owns runtime updates.
- Translation catalogs are in `frontend/src/lib/messages/ar.ts` and `en.ts`, consumed through
  `use-intl`; Radix `DirectionProvider` receives the active direction. Both catalogs must stay in
  sync because missing messages are logged during static generation without failing the build.
- Cairo and Noto Sans Arabic are bundled locally with Fontsource variable packages, keeping the
  interface offline and avoiding external font requests.

## D-008 — Radix-based primitives and the internal gallery

Status: Accepted

UI primitives in `frontend/src/components/ui/` compose `radix-ui` behavior with Tailwind v4,
`class-variance-authority`, `clsx`, and `tailwind-merge`. Icons from `assets/icons/` are copied to
`frontend/public/icons/` and rendered as currentColor masks by `AppIcon`. `/design` is an unlisted
internal gallery route for visual checks and is not part of the sidebar navigation.

## D-009 — Placeholder routes use static params

Status: Accepted

Upcoming sidebar sections share one catch-all route (`frontend/src/app/(app)/[...slug]/page.tsx`)
with `dynamicParams = false` and `generateStaticParams` derived from `frontend/src/lib/navigation.ts`.
All placeholder paths are known at build time, so static export stays compatible and navigation
configuration remains the single source of truth.

## D-010 — SQLite foundation, migrations, and data directories

Status: Accepted

- `better-sqlite3` is opened with WAL, foreign keys ON, `synchronous = NORMAL`, and a 5000 ms busy
  timeout. Electron uses `app.getPath("userData")` unless `SEVENASEB_DATA_DIR` overrides it;
  `dev:server` uses `SEVENASEB_DATA_DIR` or `./.data`. The database file is `7aseb.db`; backups
  live in `backups/` beside it.
- Migrations are append-only modules in `main/db/migrations/` registered in `MIGRATIONS`.
  `schema_migrations` is authoritative and `app_meta.schema_version` mirrors the latest version.
  Each migration runs in a transaction. A database version newer than the code supports throws
  `DatabaseVersionError` and is not modified.
- Before upgrading an existing versioned database, `openApplicationDatabase` creates an online
  `pre-migration-*.db` backup in `backups/`. Fresh databases skip that backup.

## D-011 — Backup/restore safety primitives

Status: Accepted

Backups use SQLite's online backup API and unique timestamped filenames. Before restoring, the
backup must exist, be non-empty, pass `PRAGMA integrity_check`, contain `schema_migrations`,
`settings`, and `app_meta`, and have an applied schema version. Restore validates first, then
writes a temp copy beside the target, removes stale `-wal`/`-shm` files, renames into place, and
keeps a `pre-restore-*.db` recovery copy of the previous database. Callers must close active
connections before calling restore.

## D-012 — Settings contract and validation

Status: Accepted

`shared/settings.ts` owns `AppSettings`, defaults (`7aseb`, `ar`, `EGP`, `EG`, `Africa/Cairo`,
`setupCompleted: false`), and validators. Text fields are trimmed, currency/country codes are
normalized to uppercase, timezone must be an IANA zone, unknown keys are rejected, and validation
returns field-level issues through `ValidationError`. The settings service stores the effective
object as JSON under `settings.key = 'app.settings'`; corrupted stored fields fall back to defaults
individually.

## D-013 — HTTP API foundation

Status: Accepted

- Every request gets an operation ID from `X-Operation-Id` when it matches
  `[A-Za-z0-9._:-]{1,64}`, otherwise a UUID. It is stored on `res.locals`, echoed in
  `X-Operation-Id`, and included in error envelopes.
- Errors use `{ error: { code, message, issues?, operationId? } }`. `ValidationError` maps to 400
  `validation_error`, malformed JSON to 400 `invalid_json`, oversized bodies to 413
  `payload_too_large`, unknown API routes to 404 `not_found`, rate limits to 429 `rate_limited`,
  and unhandled errors to 500 `internal_error` (logged, not leaked).
- `/api` is rate-limited to 600 requests per minute per client by default via
  `express-rate-limit` with the standard headers and a typed error envelope.
- `frontend/src/lib/api-client.ts` only allows same-origin `/api/` paths, sends an operation ID,
  serializes JSON bodies, and maps HTTP, network, invalid-response, and abort failures to
  `ApiError` with status/code/issues/operationId. Settings helpers compose on that client.

## D-014 — Native SQLite builds and test runtime

Status: Accepted

`better-sqlite3` is rebuilt for the installed Electron version by `postinstall` and
`npm run rebuild:native` (`scripts/rebuild-native.cjs`). `npm test` runs `scripts/run-tests.cjs`
under Electron's Node runtime (`ELECTRON_RUN_AS_NODE=1`), and `npm run dev:server` uses
`scripts/run-electron-node.cjs` for the same reason. Focused test files can be passed to
`npm test -- tests/<file>.test.ts`.

## D-015 — Authentication sessions and credential storage

Status: Accepted

- Passwords and PINs are hashed with bcrypt (`bcryptjs`, cost 10); raw secrets never appear in
  API responses, logs, audit metadata, or the database.
- JWT sessions use HS256 with issuer `7aseb-pos`, audience `7aseb-api`, subject = user ID,
  `jti` = session ID, and a 12-hour default TTL. Every token is verified against the
  `sessions` table and a user row fetched per request, so logout, password changes,
  deactivation, role changes, session expiry, and tampering take effect immediately.
- The JWT signing secret comes from `JWT_SECRET` (minimum 32 chars) if set; otherwise a generated
  48-byte hex secret is stored in `<dataDir>/jwt-secret` with mode 0600. An invalid stored secret
  fails startup instead of silently rotating and invalidating every session.
- Master PIN is a separate owner-managed bcrypt hash stored under the internal settings key
  `auth.masterPinHash` (never exposed through `/api/settings`). Setting it requires
  `masterPin.manage` (owner); verification is authenticated, rate-limited, and audited.

## D-016 — Roles and permissions

Status: Accepted

`shared/permissions.ts` owns the permission catalog and role matrix: owner (all), manager
(operational + staff/settings/audit view + backup), cashier (POS/orders/tables-view/catalog-view/
customers), server (POS/orders/tables/catalog-view/customers-view), and chef (kitchen/orders-view/
catalog-view/inventory-view). Backend middleware (`requireAuth`, `requirePermission`) enforces
permissions on every protected route; the UI receives effective permissions at login/`me` and
filters navigation as convenience only. Setup creates the first owner and refuses to run again if
setup is complete or any user exists.

## D-017 — Setup wizard, user management, and settings

Status: Accepted

- Setup input extends store settings with basic tax fields (`taxEnabled`, `taxRate` 0-100 up to
  two decimals) and owner credentials (optional owner PIN). Setup runs in a transaction creating
  the owner, saving settings with `setupCompleted: true`, and writing a `setup.completed` audit
  event.
- User admin is owner-only for mutations (`staff.manage`) and owner/manager for listing
  (`staff.view`). Usernames are immutable, normalized lowercase; passwords require 8-128 chars with
  a letter and digit; PINs are 4-8 digits. Password changes and deactivation revoke the target
  user's sessions. The last active owner cannot be demoted/deactivated, and users cannot
  deactivate themselves.
- Settings remain validated in `shared/settings.ts`; GET requires `settings.view`, PATCH requires
  `settings.manage`, and each PATCH records a `settings.updated` audit event with the changed keys.

## D-018 — Audit log and frontend auth flow

Status: Accepted

The `audit_log` table records timestamp, actor snapshot (id/username/role, nullable for system or
failed anonymous actions), action, optional entity type/id, JSON metadata (never secrets), and the
request operation ID. `GET /api/audit` requires `audit.view`, returns newest-first events with
`limit` (1-200, default 50) and optional `beforeId`. The renderer keeps the auth session token in
`localStorage` under `sevenaseb:auth` (with expiry check), attaches it as a bearer token in the
API client, guards `(app)` routes via `AuthGuard`, and persists the current user/permissions in a
`useSyncExternalStore` auth store. `/setup` and `/login` live outside the shell; login supports
password and PIN quick switch, and logout clears the local token after attempting server
revocation.

## D-019 — Catalog schema, money, and APIs

Status: Accepted

Catalog data lives in migration `0003-catalog`: `categories` (unique NOCASE name), `products`
(optional category with `ON DELETE SET NULL`, integer `price_minor`), `product_variants`,
`addon_groups` (unique NOCASE name, required/min/max bounds), `addons`, and
`product_addon_groups`. API prices are integer minor units (`priceMinor`); sort orders are
non-negative integers; visibility/availability is `active`. Category, group, add-on, and variant
deletes are hard deletes with defined FK cascades; category deletion leaves products
uncategorized. Product search uses case-insensitive substring matching over name, description, and
SKU with optional category/active filters. Reads/exports require `catalog.view`; mutations/imports
require `catalog.manage`. All mutations record audit events.

## D-020 — Product image pipeline and media serving

Status: Accepted

Images are uploaded as base64 PNG/JPEG/WebP data URLs (max 5 MB), decoded in the main process, and
processed by `sharp` (`limitInputPixels` 40M, auto-rotate, resize inside 800×800 without
enlargement, WebP quality 82, metadata stripped). Output is written to
`<dataDir>/media/products/<uuid>.webp`; `products.image_path` stores only the filename and API
responses expose `/media/products/<name>` URLs. `/media` is served read-only by Express with the
same security headers as the app. Upload replacement and removal delete old files; product deletion
cleans its image. Unsupported/invalid image buffers return field-level `validation_error`.

## D-021 — Catalog CSV export/import contract

Status: Accepted

Export endpoints return JSON `{ fileName, csv }`; import endpoints accept `{ csv }` (max 2 MB) and
run under `catalog.manage`. CSV is RFC 4180-style UTF-8; the parser strips a BOM, supports quoted
commas/quotes/newlines, and the serializer emits CRLF with standard escaping. Headers are exact:
categories `name,sortOrder,active`; add-on groups
`name,description,required,minSelections,maxSelections,sortOrder,active,addons` (addons as JSON);
products `name,description,sku,category,priceMinor,sortOrder,active,variants,addonGroups` (variants
and add-on group names as JSON). All rows are validated with row-numbered issues before any write;
imports run in one transaction. Categories and add-on groups upsert by case-insensitive name
(groups replace their add-on list for included groups); products are inserted with resolved
category/add-on references. Audit records summarize import counts.

## D-022 — Catalog admin UI

Status: Accepted

`/products` is the catalog admin page with Products, Categories, and Add-ons tabs. It is
permission-aware: `catalog.view` shows read-only data/exports; `catalog.manage` enables create/edit/
delete, image upload/removal, variant and add-on-group management, and CSV import. Product form
create/edit is separate from post-save image/variant/group management; extra changes refresh the
product in place while the dialog stays open. Downloads are generated client-side as Blob URLs;
image previews use Next `<Image unoptimized>` with `/media/...` URLs.

## D-023 — Pure pricing, money, and rounding rules

Status: Accepted

All money is integer minor units. Percentage adjustments are integer basis points where
`100 bps = 1%` (`percentToBasisPoints` validates 0-100 with at most two decimals). Line subtotal is
`unitPriceMinor × quantity + (Σ addon.priceMinor × addon.quantity) × quantity`. Order discount is
`fixed` (clamped to subtotal) or `percent` applied to subtotal; charges are `fixed` or `percent`
applied to the discounted subtotal, each with `taxable`. Flat tax uses the order's snapshotted
enabled flag/rate on `discountedSubtotal + taxableCharges`. Percent discounts, percent charges,
and tax each round half-up once at the order level (`calculateBasisPoints`), keeping all stored
totals deterministic integers.

## D-024 — Order schema, snapshots, and lifecycle

Status: Accepted

Migration `0004-orders` adds `orders`, `order_items`, `order_item_addons`, `order_charges`, and
`order_status_history`. Orders snapshot tax enabled/rate at creation and cache computed totals
(subtotal, discount, charges, tax, total). Items/add-ons snapshot product/variant/add-on names and
prices at add time; catalog FKs use `ON DELETE SET NULL` so historical rows survive catalog
deletion. `order_number` is sequential and unique. Orders start `open`; only `open` orders accept
edits. Transitions are `open → held` (hold), `held → open` (resume), and `open|held → cancelled`
(cancel); `completed` is reserved for Phase 6 payment settlement. Every transition writes an
`order_status_history` row (from/to, actor user id, optional note, timestamp). Invalid transitions
are `409 invalid_order_state`; edits on non-open orders are `409 order_not_editable`.

## D-025 — Order API authority and tamper rejection

Status: Accepted

Order creation, updates, and item mutations resolve catalog prices server-side only: products,
variants, and add-ons must be active and a variant/add-on must belong to the product's assigned
active add-on groups. Client payloads with price/total or other unknown fields fail
`validation_error` (`shared/orders.ts` rejects unknown keys), and totals are never accepted from
clients. Every mutation reruns `priceOrder` inside the same SQLite transaction and updates cached
totals; reads expose engine-computed totals. Orders are read with `orders.view` and mutated with
`orders.manage` (chef has view only). All mutations write audit events with order number and
changed-field metadata.

## D-026 — Payment methods and order ledger schema

Status: Accepted

Migration `0005-payments` adds `payment_methods` (unique NOCASE name, kind `cash|card|custom`,
`active`, `sort_order`) seeded with Cash and Card, plus `order_payments` and `order_refunds`.
Payments/refunds snapshot method name/kind and use `ON DELETE SET NULL` for method references, so
deleting or renaming a method never rewrites history. Payments store `amount_minor`,
`tendered_minor`, `change_minor` with DB checks (`amount > 0`, `tendered = amount + change`),
optional reference, actor, and timestamp; refunds store amount, optional reason, actor, and
timestamp. Order responses include payments, refunds, gross paid, refunded, balance, and derived
payment status; order list summaries include aggregate paid/refunded/balance/status. Payment
method listing requires `orders.view`; mutations require `settings.manage`; mutations are audited
as `payment_method.*`.

## D-027 — Checkout settlement, payment locks, and refunds

Status: Accepted

Payments are accepted only on `open` orders with a balance; multiple payments per order support
split and multi-tender checkout. Cash payments accept an applied amount and optional tendered
amount (defaults to amount; `tendered >= amount`) producing change; cash tenders with no amount
apply the smaller of tender and remaining balance. Card/custom payments accept an explicit amount
and reject `tenderedMinor`; references are optional. When net paid reaches the order total the
payment transaction transitions `open → completed` with history/audit; otherwise the order remains
open with `order.payment_recorded`. Zero-total orders complete via `POST /api/orders/:id/complete`
(non-empty, zero outstanding balance). While net paid (`payments − refunds`) is positive, edits,
hold, and cancel return `409 order_has_payments`; checkout payment completion remains allowed.
Refunds are permitted on `completed` and `open` orders up to net paid, and refunding an open order
back to zero net paid unlocks editing again. Payment status derives as refunded /
partially_refunded when refunds exist, paid when completed, partial when paid > 0, otherwise
unpaid.

## D-028 — POS, orders UI, payment-method settings, and store profile

Status: Accepted

`/pos` and `/orders` replace their placeholders and are added to `IMPLEMENTED_SLUGS`. POS keeps
server-authoritative order state: product taps create/reuse an open order and call the order API;
item/variant/add-on dialogs mirror catalog rules; adjustments, holds, resumes, cancels, and
payments all round-trip through the API and refresh from responses. POS/orders fetch display-safe
store profile data from `GET /api/store/profile` (any authenticated user) for currency formatting
instead of requiring `settings.view`. `/orders` exposes order filtering, detail, and lifecycle/
refund actions gated by `orders.view` vs `orders.manage`. Payment methods are managed from a
section on `/settings` (`PaymentMethodsPanel`) using the existing settings permission model.
Amount and percent inputs are parsed in `frontend/src/lib/amount.ts` with strict decimal rules
before being sent as integer minor units/basis points; localized API error codes map through
`use-order-error.ts`. Orders/POS messages live in shared `orderLabels`/`orderErrors` plus
`posPage`/`ordersPage` namespaces in both Arabic and English catalogs.

## D-029 — Floors, tables, and order table ownership

Status: Accepted

Migration `0006-tables-kitchen` adds `floors` and `dining_tables` plus `orders.table_id`
(`ON DELETE SET NULL`). Floor names are unique case-insensitively; table names are unique
case-insensitively within a floor; seats are integers 0–99. A partial unique index on
`orders(table_id)` for `status IN ('open','held')` enforces at most one active order per table at
the database boundary, with service checks returning `409 table_occupied` first. Only `dine_in`
orders may hold a table; switching order type away clears the table automatically. Tables with
active orders cannot be deactivated/deleted and floors with active table orders cannot be deleted;
completed/cancelled orders keep historical table links until a table is deleted (then FK nulls).
Tables API mutations require `tables.manage` (owner/manager/server); reads require `tables.view`
(cashier view-only; chef lacks access). Audit events cover `floor.*` and `table.*`.

## D-030 — Kitchen item statuses and KDS visibility

Status: Accepted

Order items carry `kitchen_status` (`pending`, `preparing`, `ready`, `served`) and
`kitchen_updated_at`. KDS tickets are open or paid (`completed`) orders that still have at least
one non-served item, ordered oldest first; held and cancelled orders never appear, and paid orders
stay visible until kitchen items are served so counter payments do not hide tickets. Kitchen
updates are bulk item-id patches under `kitchen.manage` (chef/manager/owner) in one transaction,
with ownership/state validation (`order_not_in_kitchen` for held/cancelled), `kitchen.item_status_changed`
audit events, and tickets returning `null` when no unserved items remain. Existing completed/
cancelled items are backfilled to `served` during migration so upgrades do not flood the board;
existing open items start pending. New items added to an order default to pending and make a
ticket reappear. The KDS UI polls every five seconds, applies update responses immediately, and
ignores stale poll responses.

## D-031 — Standalone service apps and shared runtime

Status: Accepted

KDS (`:3002`) and Server App (`:3003`) remain loopback-only services but now share the SQLite
database and JWT secret with POS so sessions/tokens validate across origins. Each service mounts
only the APIs its UI needs: KDS exposes auth, kitchen, and store profile; Server App exposes auth,
tables, orders, catalog, store profile, and `/media`. Electron main starts POS first (required)
and then KDS and Server App best-effort with warning logs on auxiliary failures, closing all on
quit; `dev-server.js` starts all three the same way. Standalone pages use a shared
`ServiceAuthGate` (compact staff password login, setup-required state) and `ServiceHeader`
(branding, user/role, preferences, logout). `/kds` is the three-column kitchen board; `/server`
is the waiter app with table picker, menu browsing, shared item customization, hold/cancel, and
no payment collection. POS keeps table selection in its cart and supports `/pos?order=<id>`
handoff (auto-resuming held orders) from `/tables`. LAN binding/pairing is intentionally deferred.

## D-032 — Customers and loyalty points

Status: Accepted

Migration `0007-customers` adds `customers` with a normalized unique phone (spaces, dashes,
parentheses, dots removed; leading `+` kept), optional email/notes, active flag, and stored loyalty
balance; orders reference customers via `customer_id` (`ON DELETE SET NULL`). Customer stats
(completed order count, gross completed spend, last completion) are computed from completed orders.
Customers with any order cannot be deleted (`409 customer_has_orders`); deactivation hides them from
new attachments while existing orders remain editable and keep their display name until cleared.
Loyalty uses integer points: completed orders attached to a customer earn `floor(totalMinor / 100)`
points once (tracked by `orders.loyalty_points_awarded`), recorded in `customer_loyalty_entries`
with the order id and `Order #N` reason inside the completion transaction. Zero-total completions
earn nothing and refunds do not claw points back. Manual adjustments (`POST /api/customers/:id/loyalty`)
require a non-zero signed integer and reason, cannot drive the balance negative, and are audited.
Customer reads require `customers.view`; mutations require `customers.manage`.

## D-033 — Coupons and order discount interaction

Status: Accepted

Migration `0007-customers` adds `coupons` (uppercase code unique case-insensitively, fixed
amount or percent basis points, minimum subtotal, optional max uses, active flag) and order columns
`coupon_id` (`ON DELETE SET NULL`) with `coupon_code` snapshot. Coupon usage counts orders in
`open`, `held`, or `completed` states; cancelled orders and removed coupons free usage. Coupon
management uses the new `coupons.manage` permission (owner/manager), while listing coupons and
applying them follow customer view / order manage permissions. Applying a coupon is limited to
open, unpaid-locked orders through `POST /api/orders/:id/coupon`; it replaces any manual discount
by writing the coupon adjustment into the order discount columns, validates active/min
subtotal/usage/duplicate rules, recalculates totals, and audits `order.coupon_applied`. Manual
discount updates on coupon orders are rejected with `409 coupon_applied`; removing (`DELETE
/api/orders/:id/coupon`) clears coupon and discount columns, recalculates, and audits. Deleting a
coupon keeps order snapshots/totals and code display while nulling the FK. Coupons stack with
charges/tax only through the existing order-discount pricing path.

## D-034 — Customers UI and POS/waiter integration

Status: Accepted

`/customers` replaces its placeholder and is listed in `IMPLEMENTED_SLUGS`; it hosts Customers and
Coupons tabs with permission-aware actions (customer management for owner/manager/cashier; coupon
management for owner/manager only; read-only views otherwise). Customer detail loads the loyalty
ledger in a dialog with manual adjustment controls and displays localized `Order #N` rewards.
POS cart and waiter order panel include customer selectors backed by the customers API; the POS
adjustments dialog owns coupon apply/remove actions and hides manual discount editing while a
coupon is applied, omitting the `discount` field from charge-only saves. Orders list/detail show
customer and coupon snapshots. Customer profile text uses `/api/store/profile` currency like other
screens, and all new UI strings live in `customersPage` plus shared POS/order namespaces in both
Arabic and English.

## D-035 — Sales report model and metric definitions

Status: Accepted

Reports are read-only aggregations over the existing order, item, payment, and refund tables; no
snapshot tables or stored report rows are added. Completed orders are attributed to a range by
`orders.completed_at` inside `[startUtc, endUtc)`. Summary fields are orders count, item quantity
sum, subtotal, discounts, charges, tax, sales (`SUM(orders.total_minor)`), average order (rounded to
the nearest minor unit, zero for no orders), refunds (count/sum from `order_refunds.created_at`
inside the range, independent of order completion date), and net sales (`sales - refunds`, allowed
to be negative when refunds exceed in-range sales). Breakdowns: order types are zero-filled for
`dine_in`/`takeaway`/`delivery`; payment methods group payments and refunds by snapshot
`method_name` + `method_kind` (surviving renamed/deleted methods), ordered by net descending then
payments descending then name; daily rows cover every calendar day in the range zero-filled, with
completed orders and refunds bucketed by local date in the store timezone; top products aggregates
completed order items by snapshot `product_name` + `variant_name` with revenue equal to base line
price plus add-on prices times quantity, limited to 10 rows ordered by revenue, quantity, then name.

## D-036 — Report timezone handling, range validation, and indexes

Status: Accepted

Report queries accept optional inclusive calendar dates `from`/`to` (`YYYY-MM-DD`) interpreted in
the store timezone from settings. Omitted dates default to the 7-day window ending today in that
timezone. Dates must be real calendar dates; reversed ranges and ranges longer than 366 days are
rejected with field-level `validation_error` issues (`from`/`to`). Local midnight boundaries are
resolved to UTC instants with an Intl-based zoned calendar using a binary search to find the first
millisecond whose local date is the requested date, which handles DST shifts including skipped
midnights. Migration `0008-reports` adds only indexes for report range queries: a partial index on
`orders(completed_at)` where `status = 'completed'`, plus `order_payments(created_at)` and
`order_refunds(created_at)`.

## D-037 — Reports API, CSV export format, and UI

Status: Accepted

`GET /api/reports/sales` and `GET /api/reports/sales/export` live on the POS server and require
`reports.view` (owner/manager). Export returns `{ fileName, csv }` with
`sales-report-<from>-to-<to>.csv`; CSV includes metadata (`From`, `To`, `Timezone`, `Currency`,
`Generated at`), summary, sales by day, order type, payment method, and top-product sections with
major-unit two-decimal amounts and RFC 4180 escaping. `/reports` replaces the placeholder and is
listed in `IMPLEMENTED_SLUGS`. The screen offers date presets plus custom inputs (client-side
validation mirrors date order and the 366-day limit), summary cards, daily chart/table, breakdown
tables, refresh, and an export button for the currently applied range. Stale report responses are
ignored via request-id guards, and all new strings live in both Arabic and English `reportsPage`
messages.

## D-038 — Inventory data model, quantities, and suppliers

Status: Accepted

Migration `0009-inventory` adds `suppliers`, `inventory_items`, `inventory_movements`, and
`product_recipe_items`. Quantities are integer thousandths of an item unit (`1000` milli = 1
unit) so fractional stock (for example `18.5 g` or `0.25 L`) is stored without floating-point
error; API fields and UI helpers convert decimal input to and from milli at the boundary. Stock
is stored on `inventory_items.stock_milli` and kept in sync with the append-only movement ledger;
it may be negative only through system-generated recipe usage. `stockStatus` is derived per
response: `out` when stock ≤ 0, `low` when a positive reorder level is greater than or equal to
stock, otherwise `ok`. Opening stock is accepted only when creating an item and records an
`opening` movement. Items can be deleted only when no movements or recipe lines reference them
(`409 inventory_item_in_use`); otherwise deactivate. Suppliers have unique case-insensitive
names, contact fields, and active flags; deleting a supplier nulls `inventory_items.supplier_id`
(`ON DELETE SET NULL`). Assigning a supplier requires an active supplier; keeping an unchanged
inactive supplier on unrelated item edits is allowed. Reads require `inventory.view`; mutations
require `inventory.manage`.

## D-039 — Stock movements, recipes, and sale consumption

Status: Accepted

Manual movement kinds are `purchase`, `waste`, and `adjustment` (the `opening` and `usage` kinds
are system-only). Purchase and waste take positive quantities (waste subtracts); adjustment takes
a non-zero signed quantity; waste and adjustments require a note/reason. Manual movements are
rejected with `409 insufficient_stock` if they would make stock negative. `opening` movements are
created with the opening-stock item creation; `usage` movements are created only by order
completion, include the order id and an `Order #N` note, and may drive stock negative so recipe
misconfiguration or uncounted deliveries never block checkout. Recipes are stored per product in
`product_recipe_items` (positive quantity per single product unit, unique item per product) and
replaced transactionally via `PUT /api/inventory/recipes/:productId` (empty array clears), with
product/item existence validated before writing. Both payment completion and zero-total
completion call `consumeInventoryForOrder`, which joins order items to recipe lines, multiplies
by order quantity, aggregates per inventory item, deducts stock, inserts usage movements, and
audits `inventory.usage_recorded`. Partial payments and open orders consume nothing; refunds do
not restock ingredients; recipe edits affect only future order completions.

## D-040 — Inventory API/UI and placeholder retirement

Status: Accepted

`/api/inventory` (mounted on the POS server) exposes suppliers (`GET/POST /suppliers`,
`PATCH/DELETE /suppliers/:id`), items (`GET/POST /items`, `GET/PATCH/DELETE /items/:id`,
`POST /items/:id/movements`), movements (`GET /movements?itemId=&type=&limit=1..200`, default 50),
and recipes (`GET /recipes`, `PUT /recipes/:productId`), all gated by `inventory.view` with
mutations requiring `inventory.manage`. Audit actions cover `supplier.*`, `inventory.item_*`,
`inventory.movement_recorded`, `inventory.recipe_updated`, and `inventory.usage_recorded`. The
`/inventory` screen has Items, Recipes, Movements, and Suppliers tabs with dialogs for item,
movement, history, recipe, and supplier workflows; read-only roles (chef) see the data without
change controls. Because every sidebar module is now implemented, the placeholder catch-all
route, `SectionPlaceholder`, placeholder slug filtering, `sections` messages, and the overview
upcoming-modules section were removed rather than left as dead scaffolding; `frontend` APIs and
translations keep both Arabic and English in sync.

## D-041 — Packaging, checksums, and GitHub release automation

Status: Accepted

The desktop app is packaged with electron-builder from `electron-builder.yml` into `release/`:
Linux x64 AppImage + deb, macOS arm64/x64 dmg + zip, Windows x64 NSIS; appId `com.sevenaseb.pos`,
productName `7aseb`. `frontend/out` stays generated and gitignored (rebuilt before packaging) and
is shipped outside the asar as `extraResources/frontend-out`; `main/index.ts` resolves it from
`process.resourcesPath` when packaged. Native modules (`better-sqlite3`, `sharp`, `@img`) are
unpacked from asar. App icons under `build/` are generated from `assets/7-logo.png`.
`scripts/release-assets.cjs` defines the expected artifact names per platform/version, creates
per-platform `SHA256SUMS-<platform>.txt` files, verifies hashes and exact asset presence, and
merges `SHA256SUMS.txt`. GitHub Actions mirrors the reference release lifecycle cleanly:
`ci.yml` runs `npm run verify` on Ubuntu/Node 24 with xvfb; `release.yml` triggers on version tags
matching `package.json` (no `v` prefix; hyphen suffix = prerelease) or manual dispatch with a
tag, creates/reuses a draft release with commit-derived notes, runs the verification suite, builds
artifacts in a per-platform matrix (Linux x64, macOS arm64/x64, Windows x64), uploads expected
artifacts and per-platform checksums to the draft, verifies the downloaded draft assets and
uploads `SHA256SUMS.txt`, then publishes the draft (making stable releases Latest) without ever
overwriting an already published release. Signing is optional via repository secrets
(`MAC_CERTS`, `MAC_CERTS_PASSWORD`, Apple notarization envs, `WINDOWS_CERTS`,
`WINDOWS_CERTS_PASSWORD`); without them builds are unsigned. The `.gitignore` was rewritten for
7aseb (removing FloCafe-specific and accidental `docs`/`tests` ignores, adding generated
frontend/build/data paths); git operations remain owner-managed.

## D-042 — Makefile developer workflow and CI lockfile repair

Status: Accepted

A root `Makefile` standardizes local development commands without replacing the npm scripts:
`help`, `info`, `install`, `setup`, `rebuild-native`, `dev`/`run`, `start`, `dev-server`/`serve`,
`dev-frontend`, `build*`, `verify`, `test` (`FILE=` optional), `lint`, `format`, `format-check`,
`typecheck`, `stop`/`clean-ports`, `clean`, `reset-db`, `reset-data`, `pack`, and
`dist-linux|dist-mac|dist-win`. It prepends the local nvm Node bin directory when present and
runs `dev`/`start`/`dev-server` with `SEVENASEB_DATA_DIR=$(DATA_DIR)`, where `DATA_DIR` defaults to
`./.data` (overridable by `DATA_DIR` or `SEVENASEB_DATA_DIR`), keeping make-launched dev data
isolated from Electron's real `userData`. `reset-db` first stops listeners on 3001–3003 and
deletes `7aseb.db`, its `-wal`/`-shm` files, and `jwt-secret` while preserving `media/` and
`backups/`; `reset-data` removes the whole data directory. Both refuse empty, `/`, or
repository-root targets. `clean` only removes generated build/package output (`dist/`,
`frontend/out/`, `frontend/.next/`, `release/`, tsbuildinfo) and never touches data. The
`package-lock.json` was regenerated from a clean install resolution because the earlier lock
omitted optional `@electron/windows-sign` and its transitive dependencies, which made `npm ci`
fail in CI. The merged `.gitignore` was deduplicated to the clean 7aseb rules, and local
`a7md/dev` was fast-forwarded to `main` to include the workflows, packaging config, and release
helper. Workflows use `actions/checkout@v7` and `actions/setup-node@v7`; CI is verified green on
`origin/main`.

## D-043 — Release workflow verified with 0.1.0

Status: Accepted

The first end-to-end release (`0.1.0`, annotated tag, no `v` prefix) was built and published by
`.github/workflows/release.yml` (run `52207610571`): prepare reused the draft, source
verification passed 132 tests, all four matrix builds succeeded (Linux x64, macOS arm64 on
`macos-latest`, macOS x64 on `macos-26-intel`, Windows x64), `verify-release` checked all seven
artifacts and uploaded `SHA256SUMS.txt`, and `publish-release` published the draft as Latest
(unsigned; no signing secrets configured). electron-builder expands `${arch}` to
`x86_64`/`amd64` for Linux AppImage/deb targets, so `scripts/release-assets.cjs`, its tests, and
README expect `7aseb-<version>-linux-x86_64.AppImage` and `7aseb-<version>-linux-amd64.deb`.
The publish step reads the REST release field `draft` (not GraphQL-style `isDraft`) before
PATCHing the release published. Workflow fixes made after tagging were validated against the
existing tag using `workflow_dispatch` with `tag=0.1.0`.
