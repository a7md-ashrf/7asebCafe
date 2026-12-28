# 7aseb POS

Offline-first point of sale for cafés and restaurants, built with TypeScript, Electron, Express,
Next.js static export, and SQLite.

> Current status: **Phase 10 — Inventory, recipes, and suppliers**. The shell, design system,
> data layer, setup/auth/roles/audit, catalog admin, pricing/order engine, checkout/payments, POS
> screen, orders management, payment-method settings, table/floor management, kitchen display,
> waiter ordering app, customer records, loyalty points, coupons, sales reporting with CSV export,
> and inventory management with suppliers, stock movements, and product recipes are in place.
> Electron packaging, checksum verification, and GitHub release/CI workflows are configured. All
> planned modules are complete. See [`docs/progress.md`](docs/progress.md).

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
npm run pack                # build + unpacked app in release/
npm run dist:linux          # Linux x64 AppImage + deb
npm run dist:mac            # macOS installers for the current architecture
npm run dist:win            # Windows x64 NSIS installer
npm run clean               # stop listeners on 3001, 3002, 3003
```

`better-sqlite3` is rebuilt for Electron during `npm install`. Tests and `dev:server` run through
`scripts/run-tests.cjs` / `scripts/run-electron-node.cjs` with `ELECTRON_RUN_AS_NODE=1` so they use
the Electron-compatible native build.

## Makefile workflow

A root `Makefile` wraps the common developer tasks; run `make` or `make help` for the target
list. It auto-prepends `$HOME/.nvm/versions/node/v24.7.0/bin` when present.

```sh
make install        # install root + frontend dependencies
make dev            # build and launch Electron with SEVENASEB_DATA_DIR=./.data
make dev-server     # build frontend and run POS :3001, KDS :3002, Server App :3003
make test           # all tests under Electron Node (or: make test FILE=tests/orders-api.test.ts)
make verify         # format:check, lint, typecheck, tests, builds
make stop           # free ports 3001-3003
make clean          # remove dist/, frontend/out/, frontend/.next/, release/, tsbuildinfo
make reset-db       # stop servers, then delete database + JWT secret in DATA_DIR
make reset-data     # stop servers, then delete the entire DATA_DIR
make pack           # build unpacked app in release/ (also dist-linux, dist-mac, dist-win)
```

`DATA_DIR` defaults to `./.data` and is passed as `SEVENASEB_DATA_DIR` to all make run targets,
so `make reset-db` resets that directory only — the real Electron `userData` directory is
untouched unless you point `DATA_DIR` at it. `reset-db` deletes `7aseb.db`, its `-wal`/`-shm`
files, and `jwt-secret` (keeping `media/` and `backups/`); `reset-data` removes the whole data
directory. Both run `make stop` first and refuse empty, `/`, or repository-root paths.
Example against isolated data: `make reset-db DATA_DIR="$TMPDIR/7aseb-test-data"`.

## Packaging and releases

- **Packaging (`electron-builder.yml`):** builds into `release/` with `productName` 7aseb
  (`com.sevenaseb.pos`). Targets are Linux x64 (AppImage, deb), macOS arm64 and x64
  (dmg, zip), and Windows x64 (NSIS `.exe`). App icons live in `build/` (generated from
  `assets/7-logo.png`); `frontend/out` is packaged as `extraResources/frontend-out` and loaded
  from `process.resourcesPath` when packaged. Native modules (`better-sqlite3`, `sharp`, `@img`)
  are unpacked from the asar. Use `npm run pack` for an unpacked app or the `dist:*` scripts for
  installers. Linux package metadata currently uses the placeholder maintainer
  `7aseb <noreply@7aseb.local>` in `electron-builder.yml`.
- **Generated files / git hygiene:** `frontend/out/`, `frontend/.next/`, `*.tsbuildinfo`,
  `dist/`, `release/`, and `.data/` are generated and gitignored. If `frontend/out` was
  previously committed, untrack it with `git rm -r --cached frontend/out`; CI builds it fresh
  before packaging. No generated `frontend/out` is required in the repository.
- **Release assets and checksums:** `scripts/release-assets.cjs` creates per-platform checksum
  files (`SHA256SUMS-<platform>.txt`), verifies all expected artifacts and hashes, and produces
  the combined `SHA256SUMS.txt`. Expected artifacts are
  `7aseb-<version>-linux-x86_64.AppImage`, `7aseb-<version>-linux-amd64.deb`,
  `7aseb-<version>-mac-{arm64,x64}.{dmg,zip}`, and `7aseb-<version>-win-x64.exe`.
- **CI (`.github/workflows/ci.yml`):** push to `main`/`master` and pull requests run `npm ci` (root and
  frontend) and `npm run verify` on Ubuntu with Node 24 and `xvfb-run`.
- **Releases (`.github/workflows/release.yml`):**
  - Triggered by pushing a version tag that matches `package.json` (`0.1.0`,
    `0.2.0-beta.1`, etc.; no `v` prefix), or manually with `workflow_dispatch` and an existing
    `tag` input.
  - `prepare` validates the tag/version and creates or reuses a draft GitHub release with notes
    generated from commits since the previous version tag (failing if notes are empty).
  - `verify` runs the full `npm run verify` suite on the tagged commit.
  - `build` runs Linux x64 (`ubuntu-latest`), macOS arm64 (`macos-latest`), macOS x64
    (`macos-26-intel`), and Windows x64 (`windows-latest`) jobs in parallel, each uploading its
    artifacts and per-platform checksum file to the draft release.
  - `verify-release` downloads the draft assets, verifies every expected file and hash, writes
    `SHA256SUMS.txt`, and uploads it to the draft.
  - `publish-release` marks the verified draft as published; versions with a hyphen suffix are
    published as prereleases, stable versions are marked Latest. Already published releases are
    never overwritten.
  - **Optional signing secrets:** `MAC_CERTS`, `MAC_CERTS_PASSWORD` (plus `APPLE_ID`,
    `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` for notarization) and `WINDOWS_CERTS`,
    `WINDOWS_CERTS_PASSWORD`. Without these secrets the workflow builds unsigned artifacts.

## First-run, auth, and roles

1. Launching a fresh data directory redirects to `/setup`.
2. The setup wizard collects store details, locale/currency/country/timezone, basic tax settings
   (`taxEnabled`, `taxRate`), and the owner account (password plus optional quick-switch PIN).
3. `/login` supports username/password login and PIN quick switch for active staff with a PIN.
4. Authenticated users enter the shell at `/` and see only navigation items allowed by their role.
5. `/settings` is viewable by owner/manager and editable by the owner; `/staff` is viewable by
   owner/manager and manageable by the owner; `/audit` is visible to owner/manager.

Roles and permissions live in `shared/permissions.ts`:

- **owner** — every permission (including `staff.manage`, `settings.manage`,
  `coupons.manage`, `masterPin.manage`).
- **manager** — operational access (including `inventory.manage`), `coupons.manage`,
  `reports.view`, `staff.view`, `settings.view`, `audit.view`, `backup.manage`, without
  owner-only management permissions.
- **cashier** — pos/orders/tables-view/catalog-view/customers (including customer/loyalty
  management) access; coupons are read-only.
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


## Customers, loyalty, and coupons

- **Schema (`0007-customers`):** adds `customers` (name, unique normalized phone, optional
  email/notes, active flag, loyalty points balance), `coupons` (unique case-insensitive code,
  fixed/percent discount, minimum subtotal, optional max uses, active flag), and
  `customer_loyalty_entries` (signed points, reason, optional order link, actor, timestamp).
  Orders gain `customer_id` (SET NULL), `coupon_id` (SET NULL) with `coupon_code` snapshot, and
  `loyalty_points_awarded`.
- **Customers API (`/api/customers`):** list with `search` (name/phone/email) and `active` filters,
  detail (including loyalty ledger), create/update/delete, and `POST /:id/loyalty` manual point
  adjustments. Reads need `customers.view`; mutations need `customers.manage` (owner/manager/
  cashier). Phones are normalized (spaces, dashes, parentheses, dots removed; leading `+`
  preserved) and unique; invalid phone/email and unknown fields return `validation_error`.
  Customers with orders cannot be deleted (`customer_has_orders`); deactivate instead. Audit events
  cover `customer.created|updated|deleted` and `customer.loyalty_adjusted|earned`.
- **Loyalty:** completed orders attached to a customer earn `floor(totalMinor / 100)` points
  (one point per major currency unit) exactly once, recorded in the ledger as `Order #N`;
  zero-total completions add nothing and refunds do not claw points back. Customer responses include
  lifetime completed-order count, gross completed spend, and last completed order time. Manual
  positive/negative adjustments require a non-empty reason and cannot make the balance negative
  (`409 insufficient_loyalty_points`).
- **Coupons API (`/api/coupons`):** list requires `customers.view`; create/update (`PUT` full
  replace)/delete require the new `coupons.manage` permission (owner/manager; cashier/server
  read-only). Coupons define normalized uppercase code (2–32 letters/digits/dashes/underscores),
  fixed amount or percent basis points, minimum subtotal, optional max uses, and active flag; list
  responses include current uses (open, held, and completed orders holding the coupon).
- **Order coupons:** `POST /api/orders/:id/coupon` applies a code to an open, unpaid-locked order;
  the coupon becomes the order discount (replacing any manual discount), validated for active
  state, minimum subtotal, usage limit, and duplicate application (`coupon_unavailable`,
  `coupon_min_subtotal`, `coupon_usage_limit`, `coupon_already_applied`). `DELETE
  /api/orders/:id/coupon` removes it and restores totals. Manual discount updates are rejected
  while a coupon is applied (`409 coupon_applied`); applying another coupon switches codes and
  frees the previous usage. Deleting a coupon preserves applied order totals and the code snapshot
  while clearing the FK; cancelled/removed coupons stop counting as uses. Orders include
  `customerId/customerName` and `couponId/couponCode`; audit events include
  `order.coupon_applied|removed` and `coupon.created|updated|deleted`.
- **UI (`/customers`):** Customers and Coupons tabs. Customers supports search, active/inactive
  filter, create/edit/delete dialogs, table view with points/orders/spend/status, and a detail
  dialog with contact info, stats, loyalty balance/rule/history, and guarded manual point
  adjustment form. Coupons supports owner/manager create/edit/delete with fixed/percent value,
  minimum subtotal, optional max uses, and active toggle; other customer-view roles see read-only
  coupons. POS and waiter app load customers into a cart/order selector; POS adjustments dialog
  applies/removes coupon codes with localized validation; order details show customer and coupon.

## Reports

- **Schema indexes (`0008-reports`):** adds an index on completed orders' `completed_at` and
  indexes on payment/refund `created_at` for report range queries (no new tables).
- **Sales report API (`/api/reports`):** `GET /api/reports/sales` and
  `GET /api/reports/sales/export` accept optional inclusive calendar dates `from` and `to`
  (`YYYY-MM-DD`) interpreted in the store timezone from settings; omitting them defaults to the last
  7 days ending today in that timezone. Invalid calendar dates, `from > to`, and ranges over 366
  days return `400 validation_error`. Both endpoints require `reports.view` (owner/manager);
  unauthenticated requests get `401`, other roles `403`.
- **Report model:** completed orders are attributed by `completed_at` falling inside the UTC range
  derived from local midnight boundaries (DST-aware). Summary: completed orders, items sold,
  subtotal, discounts, charges, tax, sales (`totalMinor` sum), average order (rounded to nearest
  minor unit), refunds counted by `order_refunds.created_at` in range, net sales (sales minus
  refunds, may be negative when refunds exceed in-range sales). Breakdowns: by order type
  (dine-in/takeaway/delivery, zero-filled), by payment method snapshot (`method_name` +
  `method_kind`, payments and refunds count/amount/net, sorted by net descending), by day
  (every calendar day in range zero-filled with orders/sales/refunds/net), and top 10
  product/variant snapshots by item revenue (base price plus add-ons, tie-broken by quantity and
  name).
- **CSV export:** returns `{ fileName, csv }` where `fileName` is
  `sales-report-<from>-to-<to>.csv`; sections cover report metadata, summary, sales by day, order
  type, payment method, and top products with major-unit decimal amounts and RFC 4180 escaping.
- **UI (`/reports`):** permission-gated screen with Today/Last 7 days/Last 30 days/This month
  presets plus custom from/to date inputs (client-side validation mirrors the 366-day limit), KPI
  summary cards and secondary totals, daily sales chart + table, order type/payment method tables,
  top products table, refresh, and "Export CSV" downloading via `downloadTextFile` after calling
  the export endpoint.

## Inventory, recipes, and suppliers

- **Schema (`0009-inventory`):** adds `suppliers` (unique case-insensitive name, contact fields,
  notes, active), `inventory_items` (unique case-insensitive name, unit, optional supplier FK
  `SET NULL`, `stock_milli`, `reorder_level_milli`, active, notes), `inventory_movements`
  (`opening|purchase|adjustment|waste|usage`, signed delta, note, optional order link `SET NULL`,
  actor, timestamp), and `product_recipe_items` (unique product+inventory item pair, positive
  quantity). Quantities are integer thousandths of a unit (`1000` milli = one unit, so `1.5` is
  `1500`).
- **Suppliers API (`/api/inventory/suppliers`):** list with `search`/`active` filters and linked
  item counts; create/update/delete. Duplicate names return `409 supplier_name_taken`; deleting a
  supplier clears links on items (`SET NULL`). Audit `supplier.created|updated|deleted`.
- **Items API (`/api/inventory/items`):** list with `search`/`active` filters, get, create
  (optional non-negative opening stock recorded as an `opening` movement), update (stock is not
  directly editable; sends without `openingStockMilli`), and delete (blocked with
  `409 inventory_item_in_use` when movements or recipes reference the item; deactivate instead).
  Responses include supplier name and derived `stockStatus`: `out` when stock ≤ 0, `low` when a
  positive reorder level covers the stock, otherwise `ok`. Assigning a supplier requires an active
  supplier; keeping an unchanged inactive supplier on unrelated edits is allowed. Audit
  `inventory.item_created|updated|deleted`.
- **Movements API (`/api/inventory/items/:id/movements`, `/api/inventory/movements`):** manual
  movements are `purchase` (positive quantity added), `waste` (positive quantity subtracted), and
  `adjustment` (non-zero signed quantity). Waste and adjustments require a note; any manual
  movement that would make stock negative returns `409 insufficient_stock`. `opening` movements
  come only from item creation; `usage` movements are system-generated. Movement history supports
  `itemId`, `type`, and `limit` (1-200, default 50), newest first, and includes item name/unit.
  Audit `inventory.movement_recorded`.
- **Recipes API (`/api/inventory/recipes`):** list products with their ingredients; `PUT
  /api/inventory/recipes/:productId` replaces the full recipe transactionally (empty array clears),
  validating product existence, inventory item existence, positive quantities, and uniqueness.
  Audit `inventory.recipe_updated`.
- **Inventory consumption:** when an order completes (payment completion or zero-total completion),
  each order item's product recipe is multiplied by the item quantity, aggregated per inventory
  item, deducted from stock, and recorded as `usage` movements linked to the order with `Order #N`
  notes; audit `inventory.usage_recorded`. Stock may go negative when recipe usage exceeds
  available stock. Open/partially paid orders consume nothing; refunds do not restock ingredients.
- **Permissions:** all `/api/inventory` routes require `inventory.view` (owner/manager/chef) and
  mutations additionally require `inventory.manage` (owner/manager). Cashier/server accounts have
  no inventory access.
- **UI (`/inventory`):** Items, Recipes, Movements, and Suppliers tabs. Items show active/low/out
  summary counters, search and stock-status filters, create/edit dialogs (opening stock on
  create), a movement dialog with type-specific hints and current stock, and an item history
  dialog with localized order-usage notes. Recipes support create/edit dialogs with dynamic
  ingredient rows and a confirmed clear action; Movements lists recent movements with a type
  filter; Suppliers supports search/status filters and CRUD. Read-only roles see the same data
  without management actions. All strings live in Arabic and English.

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
  floors, dining tables, order table links, and kitchen item statuses; `0007-customers` adds
  customers, coupons, loyalty ledger entries, and order customer/coupon/loyalty columns;
  `0008-reports` adds reporting range indexes; `0009-inventory` adds suppliers, inventory items,
  movements, and recipe links. Existing versioned databases get a `pre-migration-*.db` backup
  before pending migrations; newer databases fail closed.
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
- `/customers` — customer records, loyalty points/history, and coupon management.
- `/reports` — sales report with date presets/custom range, summary cards, daily chart, order
  type/payment method/top product breakdowns, and CSV export.
- `/inventory` — stock items, movement history, suppliers, and product recipes with automatic
  recipe consumption on completed sales.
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
              kitchen, customers, coupons, reports, inventory routers
  services/   auth, users, settings, audit, credentials, catalog/*, orders/*, payments/*,
              tables/*, kitchen/*, customers/*, coupons/*, reports/*, inventory/* services
  security/   JWT secret loading/generation
  logging/    structured logger
shared/     Pure shared code: auth/catalog/order/payment/table/kitchen/customer/coupon/report/
            inventory validation and CSV, permissions, settings, money/pricing, errors, ports, CSP
frontend/   Next.js 16 static-export renderer (own package.json and lockfile)
  src/app/      (app) shell, /setup, /login, /pos, /orders, /tables, /customers, /reports,
                /products, /inventory, /design, /kds, /server
  src/components/ui/       design primitives
  src/components/auth/     auth page shell and loading view
  src/components/catalog/  products, categories, add-on groups panels
  src/components/pos/      POS screen, item dialog, cart, checkout, adjustments, open orders
  src/components/orders/   orders list, detail dialog, status/payment/kitchen/table badges
  src/components/tables/   tables screen and floor/table dialogs
  src/components/kds/      standalone KDS board and ticket cards
  src/components/waiter/   waiter app table picker and order panel
  src/components/service/  standalone service auth gate and header
  src/components/customers/ customers screen, detail/loyalty dialog, customer/coupon dialogs
  src/components/reports/   reports screen, range filters, summary cards, breakdown panels
  src/components/inventory/ inventory screen, panels, badges, item/movement/recipe dialogs
  src/components/settings/ payment methods panel
  src/components/shell/    app shell, sidebar, top bar
  src/lib/       API clients (auth/users/audit/settings/catalog/orders/payments/store/tables/
                 kitchen/customers/coupons/reports/inventory), amount/date/quantity helpers,
                 auth store, prefs, messages, error hooks
build/      Generated application icons (from assets/) used by electron-builder
tests/      Node test suites (run under Electron's Node), helpers in tests/helpers/
scripts/    Build, test runner, Electron-node wrapper, native rebuild, release-assets helper
.github/    CI and release GitHub Actions workflows
electron-builder.yml  Packaging targets, icons, extraResources, and output configuration
assets/     Supplied 7aseb brand assets, icons, and theme tokens (read-only source)
docs/       Progress, decisions, and later architecture documentation
FloCafe/    Reference-only upstream project; excluded from every build and check
```

`FloCafe/` is not part of the application and must never be copied into it. This is a clean-room
implementation; see [`AGENTS.md`](AGENTS.md) and [`docs/decisions.md`](docs/decisions.md).

## Git

Project scripts and tooling do not run git commands and do not modify git files. Git is managed
separately by the project owner.
