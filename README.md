# 7aseb POS

Offline-first point of sale for cafés and restaurants, built with TypeScript, Electron, Express,
Next.js static export, and SQLite.

> Current status: **Phase 7 — Tables, KDS, and waiter app**. The shell, design system, data layer,
> setup/auth/roles/audit, catalog admin, pricing/order engine, checkout/payments, POS screen,
> orders management, payment-method settings, table/floor management, kitchen display, and the
> waiter ordering app are in place. Customers, reports, and inventory come next. See
> [`docs/progress.md`](docs/progress.md).

## Requirements

- Node.js `>= 22.12.0` and npm.
- On this development machine `node` is not on the default shell `PATH`; use:
  `export PATH="$HOME/.nvm/versions/node/v24.7.0/bin:$PATH"`.

## Install and run

```sh
npm install                 # installs dependencies and rebuilds better-sqlite3 for Electron
npm --prefix frontend install
npm run dev                 # builds both packages, then launches Electron
```

Other useful commands:

```sh
npm run dev:server          # build backend; run POS :3001, KDS :3002, Server App :3003
npm run dev:frontend        # browser-only Next.js dev server
npm run build               # build backend to dist/ and frontend static export to frontend/out
npm run lint                # oxlint for backend and frontend
npm run format              # oxfmt for backend and frontend
npm run typecheck           # TypeScript checks for backend/tests and frontend
npm test                    # run tests under Electron's Node runtime
npm test -- tests/auth-api.test.ts       # run one focused test file
npm run rebuild:native      # rebuild better-sqlite3 for the installed Electron version
npm run verify              # format:check, lint, typecheck, test, build
npm run clean               # stop listeners on 3001, 3002, 3003
```

`better-sqlite3` is rebuilt for Electron during `npm install`. Tests and `dev:server` run through
`scripts/run-tests.cjs` / `scripts/run-electron-node.cjs` with `ELECTRON_RUN_AS_NODE=1` so they use
the Electron-compatible native build.

## First-run, auth, and roles

1. Launching a fresh data directory redirects to `/setup`.
2. The setup wizard collects store details, locale/currency/country/timezone, basic tax settings
   (`taxEnabled`, `taxRate`), and the owner account (password plus optional quick-switch PIN).
3. `/login` supports username/password login and PIN quick switch for active staff with a PIN.
4. Authenticated users enter the shell at `/` and see only navigation items allowed by their role.
5. `/settings` is viewable by owner/manager and editable by the owner; `/staff` is viewable by
   owner/manager and manageable by the owner; `/audit` is visible to owner/manager.

Roles and permissions live in `shared/permissions.ts`:

- **owner** — every permission (including `staff.manage`, `settings.manage`, `masterPin.manage`).
- **manager** — operational access, `staff.view`, `settings.view`, `audit.view`, `backup.manage`,
  without owner-only management permissions.
- **cashier** — pos/orders/tables-view/catalog-view/customers access.
- **server** — pos/orders/tables/catalog-view/customers-view access.
- **chef** — kitchen, orders-view, catalog-view, inventory-view access.

Every backend route enforces `requireAuth` and, where applicable, `requirePermission`; UI
navigation filtering is convenience only and never replaces server checks.

## Catalog

- **Data model:** migration `0003-catalog` adds `categories`, `products`, `product_variants`,
  `addon_groups`, `addons`, and `product_addon_groups`. Prices are integer minor units
  (`priceMinor`); ordering uses non-negative `sortOrder`; visibility uses `active`.
- **API (`/api/catalog`):** categories (`/categories`), add-on groups and add-ons
  (`/addon-groups`, `/addon-groups/:id/addons`), products (`/products` with `search`, `categoryId`,
  `active` filters), variants (`/products/:id/variants`), add-on group assignment
  (`PUT /products/:id/addon-groups`), and images (`PUT/DELETE /products/:id/image`).
  `catalog.view` permits reads/exports; `catalog.manage` (owner/manager) permits mutations/imports.
- **Images:** uploads are PNG/JPEG/WebP data URLs up to 5 MB, validated and normalized with `sharp`
  to WebP (max 800×800, metadata stripped), stored under `<dataDir>/media/products/`, served from
  `/media/products/<uuid>.webp`, replaced on re-upload, and deleted with the product/removal.
- **CSV:** `GET /api/catalog/{categories,addon-groups,products}/export` returns
  `{ fileName, csv }`; `POST .../import` accepts `{ csv }`. Imports validate the whole file with
  row-numbered issues before writing in a transaction. Categories/groups upsert by name (groups
  replace their add-on list); products are created with variants and add-on groups resolved by
  name. Invalid files make no partial changes.
- **UI:** `/products` catalog page with Products, Categories, and Add-ons tabs, search/filter,
  create/edit/delete, variants, add-on group assignment, image upload/remove, and CSV
  export/import. Product images render from `/media`.

## Pricing and orders

- **Pricing engine (`shared/pricing.ts`, `shared/money.ts`):** pure integer-minor arithmetic.
  Line subtotal = `unitPriceMinor × quantity + Σ(addon.priceMinor × addon.quantity) × quantity`.
  Order discounts are fixed or percent (basis points 0–10000, 100 bps = 1%); fixed discounts cap at
  subtotal. Charges are fixed/percent with a `taxable` flag applied to the discounted subtotal.
  Tax uses an order-snapshotted flat rate (from settings at order creation) on discounted subtotal
  + taxable charges. Percent discounts, percent charges, and tax use half-up rounding once per
  order-level calculation. If tax is disabled, tax is zero.
- **Orders schema (`0004-orders`):** `orders`, `order_items`, `order_item_addons`, `order_charges`,
  and `order_status_history`. Items/add-ons snapshot names and prices at add time; catalog price
  changes never alter existing items. Catalog FKs are `ON DELETE SET NULL` so history survives
  product/add-on deletion. Orders snapshot tax enabled/rate at creation.
- **Lifecycle:** orders start `open`; only `open` orders accept item/order edits. Active add-on
  groups enforce required/min/max selection bounds when items are added or their add-ons change.
  `open → held` via hold, `held → open` via resume, `open|held → cancelled` via cancel (optional
  reason), and `open → completed` on full payment (or zero-total completion). Every transition
  writes status history with actor and timestamp; invalid transitions return `409 invalid_order_state`,
  edits on non-open orders return `409 order_not_editable`.
- **Order API (`/api/orders`):** `GET /` with `status`/`orderType` filters (newest `orderNumber`
  first), `POST /`, `GET /:id`, `PATCH /:id` (orderType, notes, discount, charges),
  `POST /:id/items`, `PATCH/DELETE /:id/items/:itemId`, `POST /:id/hold|resume|cancel`,
  `POST /:id/payments`, `POST /:id/complete`, `POST /:id/refunds`. `orders.view` guards reads
  (chef/owner/manager/cashier/server); `orders.manage` guards mutations (not chef). Product/variant/
  add-on prices are resolved server-side from active catalog entries and valid add-on assignments;
  any client-supplied price/total/unknown field is rejected with `validation_error`. All totals are
  recomputed transactionally after every mutation.
- **Payments and checkout:** migration `0005-payments` adds `payment_methods` (seeded `Cash` and
  `Card`), `order_payments`, and `order_refunds`. A payment snapshots method name/kind,
  amount, tendered amount, change, and optional reference; cash tendered amounts compute change,
  while card/custom payments carry no tender overage. Multiple payments per order support split
  and multi-tender checkout; when net paid reaches the order total, the order transitions to
  `completed` automatically in the same transaction. Zero-total orders complete through
  `POST /:id/complete` (requires at least one item and no outstanding balance).
- **Payment locks and refunds:** while an order has net payments (`payments − refunds > 0`), item
  and order edits, hold, and cancel return `409 order_has_payments`; the order can still finish
  payment at checkout. Refunds are allowed on `completed` orders and on paid `open` orders, up to
  the net amount paid; refunding restores editability when an open order's net paid returns to
  zero. Refund method name/kind are snapshotted; deleting a payment method nulls the FK but keeps
  historical snapshots.
- **Payment methods API (`/api/payment-methods`):** `GET /` requires `orders.view`; `POST /`,
  `PATCH /:id`, and `DELETE /:id` require `settings.manage` (owner). Names are unique
  case-insensitively, kinds are `cash`, `card`, or `custom`, and mutations are audited
  (`payment_method.*`). Inactive methods are rejected at checkout/refund.
- **Store profile (`/api/store/profile`):** any authenticated user can read display-safe store
  settings (`storeName`, `currency`, `locale`, `timezone`, tax display fields) so POS/checkout can
  format money without requiring `settings.view`.
- **UI:** `/pos` is the cashier screen with product search/category filters, product cards,
  variant/add-on customization with group bounds, an order cart with quantity/edit/notes controls,
  order type selector, discount/charges dialog, hold/resume via open-orders dialog, cancel dialog,
  and a checkout dialog supporting cash tendered/change preview, card/custom references, split
  payments, zero-total completion, and a completion summary. `/orders` lists orders with
  status/type filters, detail view (items, totals, payments, refunds, status history), and
  role-aware actions (hold, resume, cancel, zero-total complete, refund). `/settings` includes
  payment-method management for the owner.

## Payments and checkout schema details

- **Schema (`0005-payments`):** `payment_methods` (`id`, unique NOCASE `name`, `kind`, `active`,
  `sort_order`, timestamps); `order_payments` (`order_id` cascade, snapshot method name/kind,
  `amount_minor`, `tendered_minor`, `change_minor`, `reference`, `created_by_user_id`, timestamp,
  checks for positive amount and `tendered = amount + change`); `order_refunds` (`order_id` cascade,
  snapshot method name/kind, `amount_minor`, `reason`, `created_by_user_id`, timestamp). Method FKs
  use `ON DELETE SET NULL`.
- **Order payment state:** order responses now include `payments`, `refunds`, `amountPaidMinor`,
  `amountRefundedMinor`, `balanceMinor`, and `paymentStatus` (`unpaid`, `partial`, `paid`,
  `partially_refunded`, `refunded`). Order list summaries include the same aggregate amounts/status.
- **Audit actions:** `order.payment_recorded`, `order.completed`, `order.refunded`, and
  `payment_method.created|updated|deleted`.


## Tables, kitchen display, and waiter app

- **Schema (`0006-tables-kitchen`):** adds `floors` and `dining_tables` (floor cascade, unique
  case-insensitive floor names and table names per floor, seats 0–99, sort order, active flag).
  Adds `orders.table_id` (`ON DELETE SET NULL`) with a partial unique index enforcing at most one
  active (`open` or `held`) order per table. Adds `order_items.kitchen_status`
  (`pending`, `preparing`, `ready`, `served`) and `kitchen_updated_at`; legacy completed/cancelled
  items are backfilled to `served` while existing open items start as `pending`.
- **Table rules:** only `dine_in` orders may hold a table; tables must be active; assigning a table
  already used by another active order returns `409 table_occupied`. Switching a dine-in order to
  takeaway/delivery clears its table; assigning a table to a non-dine-in order is a validation
  error. Tables with active orders cannot be deactivated or deleted, and floors with active table
  orders cannot be deleted. Orders expose `tableId`/`tableName`; table list responses include
  derived status (`available`, `occupied`, `inactive`) and active-order summary.
- **Table API (`/api/tables`):** `GET/POST /floors`, `PATCH/DELETE /floors/:id`, `GET/POST /tables`,
  `PATCH/DELETE /tables/:id`; reads require `tables.view`, mutations require `tables.manage`.
  Floors/tables mutations are audited (`floor.*`, `table.*`).
- **Kitchen API (`/api/kitchen`):** `GET /tickets` (`kitchen.view`) returns open and paid
  (`completed`) orders with at least one non-served item, oldest first, including table/type/notes,
  paid flag, and item details (variant, quantity, add-ons, notes, kitchen status, updated time).
  `PATCH /tickets/:orderId/items` (`kitchen.manage`) accepts `{ itemIds, kitchenStatus }` for one
  or many items in a single transaction, validates ownership/state (`order_not_in_kitchen` for
  held/cancelled orders), and audits `kitchen.item_status_changed`. Tickets leave the board when
  all items are served or the order is no longer active; new items added later reappear as
  `pending`. New orders/paid orders remain visible until served so paid counter orders still reach
  the kitchen.
- **KDS standalone app (`:3002`, `/kds/`):** served by `main/kds-server.ts` with its own login
  gate (`/api/auth`, `/api/kitchen`, `/api/store`). Chef/manager/owner roles (`kitchen.view`) see a
  three-column board (new, preparing, ready) with per-item next-status actions, ticket-level
  start/ready/serve actions, paid badge, elapsed minutes, table/type identity, item notes/add-ons,
  manual refresh, and 5-second auto-refresh. Updates apply optimistically from the API response and
  guard against stale poll responses.
- **Waiter app (`:3003`, `/server/`):** served by `main/server-app.ts` with its own login gate and
  scoped API (`/api/auth`, `/api/tables`, `/api/orders`, `/api/catalog`, `/api/store`, `/media`).
  Staff with `tables.view` + `orders.manage` pick an active table to start a new dine-in order or
  resume an existing/held one, browse/search the menu with category filters, customize variants and
  add-ons through the shared item dialog, adjust item quantities/edit notes/remove items, view
  server-calculated totals, hold or cancel the order, and return to the table list.
- **POS and orders integration:** POS cart shows a table selector for dine-in orders
  (`GET /api/tables`), supports loading an order from `/pos?order=<id>` (resuming held orders
  automatically for table handoff), and shows table names in order details. `/tables` provides
  floor/table administration plus start/open-order actions, and `/orders` shows table names and
  per-item kitchen status badges.
- **Multi-service runtime:** Electron and `dev-server.js` share one SQLite database and JWT secret
  across POS, KDS, and Server App processes. KDS/Server App authenticate against their own origin
  and share sessions/tokens with the POS API; all three continue to bind `127.0.0.1` (LAN
  exposure/pairing remains future work). If an auxiliary service port is unavailable at Electron
  startup, the POS still starts and the failure is logged.

## Data and API foundation

- **Local data:** SQLite database `7aseb.db`, a `backups/` directory, a `media/` directory, and a
  generated `jwt-secret` file (mode `0600`) when `JWT_SECRET` is not provided. Electron defaults to
  its `userData` directory; `dev:server` defaults to `./.data`. Override with `SEVENASEB_DATA_DIR`.
- **SQLite setup:** WAL journal mode, foreign keys enabled, `synchronous = NORMAL`, and a 5000 ms
  busy timeout.
- **Migrations:** ordered migrations in `main/db/migrations/` are recorded in `schema_migrations`
  and mirrored to `app_meta.schema_version`. Migration `0002-auth-audit` adds `users`, `sessions`,
  and `audit_log`; `0003-catalog` adds catalog tables; `0004-orders` adds order/item/charge/history
  tables; `0005-payments` adds payment methods, payments, and refunds; `0006-tables-kitchen` adds
  floors, dining tables, order table links, and kitchen item statuses. Existing versioned databases
  get a `pre-migration-*.db` backup before pending migrations; newer databases fail closed.
- **Authentication:** bcrypt hashes (cost 10) for passwords and PINs; HS256 JWT sessions (12-hour
  default) backed by a `sessions` table so logout, password changes, deactivation, and expiry
  invalidate tokens. `JWT_SECRET` (minimum 32 chars) overrides the generated data-dir secret.
  Authenticated requests use `Authorization: Bearer <token>`.
- **Master PIN:** owner-only `PUT /api/auth/master-pin` sets a hashed master PIN; authenticated
  staff can verify it through `POST /api/auth/master-pin/verify` (audited, rate-limited).
- **Settings:** `GET /api/settings` requires `settings.view`; `PATCH /api/settings` requires
  `settings.manage` and is audited. Defaults, normalization, tax fields, and validation live in
  `shared/settings.ts`. `GET /api/store/profile` exposes display-safe store fields to any
  authenticated user for POS/orders currency formatting.
- **Users:** `GET /api/users` requires `staff.view`; `POST /api/users` and `PATCH /api/users/:id`
  require `staff.manage`. Updates revoke sessions on password change or deactivation, and the last
  active owner cannot be demoted/deactivated.
- **Audit:** `GET /api/audit` requires `audit.view`, supports `limit` (1-200, default 50) and
  `beforeId`, and returns newest-first events for setup, logins/failures, logout, quick switch,
  master PIN actions, user changes, and settings updates.
- **API envelope:** errors use `{ "error": { "code", "message", "issues?", "operationId" } }`.
  Requests accept a safe `X-Operation-Id` (else UUID generated) echoed in the response header.
  `/api` is rate-limited to 600 requests/minute per client by default; login, quick switch, and
  master PIN verification have an additional 30/minute limiter. Auth failures use `401`
  (`unauthenticated`, `invalid_session`, `invalid_credentials`, `invalid_master_pin`) and `403
  forbidden`; both are returned in the same envelope.
- **Backup/restore primitives:** online SQLite backups, integrity and schema validation before
  restore, and an automatic `pre-restore-*.db` recovery copy. Restore requires all connections
  closed first.
- **Frontend API client:** `frontend/src/lib/api-client.ts` restricts requests to same-origin
  `/api/` paths, adds `Authorization: Bearer` from stored auth, sends operation IDs, parses error
  envelopes into `ApiError`, and handles network/abort failures.

## Interface preview

- `/setup` — first-run store and owner setup wizard.
- `/login` — password login and PIN quick-switch profile picker.
- `/` — authenticated shell overview.
- `/pos` — point of sale: product selection, customization, cart, discounts/charges, held orders,
  and split/multi-tender checkout.
- `/orders` — order list/detail with payments, refunds, status history, and lifecycle actions.
- `/products` — catalog admin: products, categories, variants, add-on groups, images, CSV tools.
- `/settings` — store/tax settings, master PIN, and payment-method management (owner edits;
  manager read-only). `/staff`, `/audit` — owner/manager tools with role-aware UI.
- `/tables` — floors and tables management with live occupancy and start/open-order handoff to
  POS.
- `/inventory`, `/customers`, `/reports` — phase placeholder screens.
- `/design` — internal component gallery; not linked in navigation.
- `/kds` — standalone kitchen display board (served on `:3002` with its own login); `/server` —
  standalone waiter ordering app (served on `:3003` with its own login).

Preferences (theme and language) persist under `sevenaseb:preferences`; auth session persists
under `sevenaseb:auth`. Cairo and Noto Sans Arabic fonts are bundled through Fontsource.

## Services

| Service | Default URL | Entry point |
| --- | --- | --- |
| POS API + static UI | `http://127.0.0.1:3001` | `main/server.ts` |
| Kitchen Display System | `http://127.0.0.1:3002` | `main/kds-server.ts` |
| Server / waiter app | `http://127.0.0.1:3003` | `main/server-app.ts` |

Override ports with `PORT`, `KDS_PORT`, and `SERVER_APP_PORT` (see `.env.example`). All three
services share the database and JWT secret, expose scoped APIs under `/api`, and bind to
`127.0.0.1`; LAN exposure and pairing are deferred to a later phase.

## Layout

```text
main/       Electron lifecycle, secure preload bridge, Express services
  db/         SQLite connection, migration runner/registry, backups, user/session repositories
  http/       service app factory, operation context, errors, rate limiting, auth middleware
  routes/     auth, users, settings, audit, catalog, orders, payment-methods, store, tables,
              kitchen routers
  services/   auth, users, settings, audit, credentials, catalog/*, orders/*, payments/*,
              tables/*, kitchen/* services
  security/   JWT secret loading/generation
  logging/    structured logger
shared/     Pure shared code: auth/catalog/order/payment/table/kitchen validation, permissions,
            settings, money/pricing, CSV, errors, ports, CSP
frontend/   Next.js 16 static-export renderer (own package.json and lockfile)
  src/app/      (app) shell, /setup, /login, /pos, /orders, /tables, /products, /design, /kds,
                /server
  src/components/ui/       design primitives
  src/components/auth/     auth page shell and loading view
  src/components/catalog/  products, categories, add-on groups panels
  src/components/pos/      POS screen, item dialog, cart, checkout, adjustments, open orders
  src/components/orders/   orders list, detail dialog, status/payment/kitchen/table badges
  src/components/tables/   tables screen and floor/table dialogs
  src/components/kds/      standalone KDS board and ticket cards
  src/components/waiter/   waiter app table picker and order panel
  src/components/service/  standalone service auth gate and header
  src/components/settings/ payment methods panel
  src/components/shell/    app shell, sidebar, top bar, route placeholders
  src/lib/       API clients (auth/users/audit/settings/catalog/orders/payments/store/tables/
                 kitchen), amount helpers, auth store, prefs, messages, error hooks
tests/      Node test suites (run under Electron's Node), helpers in tests/helpers/
scripts/    Build, test runner, Electron-node wrapper, native rebuild, maintenance scripts
assets/     Supplied 7aseb brand assets, icons, and theme tokens (read-only source)
docs/       Progress, decisions, and later architecture documentation
FloCafe/    Reference-only upstream project; excluded from every build and check
```

`FloCafe/` is not part of the application and must never be copied into it. This is a clean-room
implementation; see [`AGENTS.md`](AGENTS.md) and [`docs/decisions.md`](docs/decisions.md).

## Git

Project scripts and tooling do not run git commands and do not modify git files. Git is managed
separately by the project owner.
