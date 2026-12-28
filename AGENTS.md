# 7aseb POS agent guide

7aseb is a clean-room, offline-first café/restaurant POS (TypeScript, Electron, Express 5,
Next.js 16 static export, React 19, SQLite via `better-sqlite3`). Root is this directory.

## Hard rules

- **Never touch git** (no git commands; never edit `.git`, `FloCafe/.git` or VCS metadata).
  `.gitignore` changes only with explicit owner approval; owner manages source control.
- **Never copy FloCafe.** `FloCafe/` is a read-only behavioral reference; do not import, copy, adapt
  or include its source, tests, migrations, CSS, strings, translations, docs, or branding. It is
  excluded from tooling/build; new code must be original.
- **7aseb visual assets come from `assets/`** (logos, loaders, favicon, icons, theme tokens);
  `assets/` and `FloCafe/` are read-only inputs.
- Local Node: `export PATH="$HOME/.nvm/versions/node/v24.7.0/bin:$PATH"` (≥22.12).

## Layout and boundaries

- `main/` — Electron lifecycle/preload/Express/build: `db/` (SQLite, migrations, backups, repos),
  `http/` (service app, errors, rate limits, auth middleware, `/media`), `routes/` + `services/`
  (auth, users, settings, audit, catalog, orders, payments, store, tables, kitchen, customers,
  coupons, reports, inventory), `security/`, `logging/`.
- `shared/` — pure code: auth, permissions, settings, catalog, CSV, money/pricing,
  orders/payments, tables, kitchen, customers/coupons, reports, inventory, errors, ports, CSP.
- `frontend/` — own package/lockfile, static export only. Guarded `(app)` routes: `/`, `/pos`,
  `/orders`, `/tables`, `/customers`, `/reports`, `/products`, `/inventory`, `/settings`, `/staff`,
  `/audit`, `/design`; `/setup`, `/login`, `/kds`, `/server` outside. `components/` mirrors routes
  plus `ui/`, `auth/`, `service/`, `shell/`, `providers/`; `lib/`: API clients, helpers, auth
  store/token, prefs, navigation, messages, error hooks.
- `tests/` (`node:test` + `tsx` + `supertest` via `scripts/run-tests.cjs`; `tests/helpers/`),
  `scripts/` (build/test/electron-node/rebuild/release-assets; `dev-server.js`), `build/` (generated
  app icons from `assets/`), `.github/workflows/` (`ci.yml`, `release.yml`), `electron-builder.yml`
  (packaging config; `release/` is build output, gitignored), `Makefile` (developer tasks).

## Services and entry points

- POS `main/server.ts` → `:3001` (`PORT`): auth, users, settings, audit, catalog, orders, tables,
  kitchen, payment-methods, store, customers, coupons, reports, inventory APIs + `/media` + UI.
  Electron/`dev-server.js` share DB/mediaDir/JWT secret and close DB on shutdown.
- KDS `main/kds-server.ts` :3002 (`KDS_PORT`): auth, kitchen, store + `/kds/`. Server App
  `main/server-app.ts` :3003 (`SERVER_APP_PORT`): auth, tables, orders, catalog, customers, store,
  `/media` + `/server/`. Shared DB/JWT, bind `127.0.0.1` (LAN/pairing deferred); Electron starts
  POS then auxiliary services best-effort.
- Build: `main/` → `dist/main/index.js`; preload `main/preload.ts`; packaged UI loads from
  `Resources/frontend-out` (`process.resourcesPath`). Window/security policy (`contextIsolation`,
  `sandbox`, no `nodeIntegration`, CSP) must never weaken. Static export `frontend/out`:
  `output: "export"`, `trailingSlash`, `images.unoptimized`, `turbopack.root` pinned.

## Commands (run from project root)

```sh
npm install && npm --prefix frontend install
npm run dev          # build + clean ports + Electron
npm run dev:server   # POS :3001 + KDS :3002 + Server App :3003
npm run dev:frontend # Next dev
npm run build        # backend + frontend
npm run lint && npm run format && npm run format:check && npm run typecheck
npm test             # Electron Node; optional test file arg
npm run verify       # all checks + builds
npm run pack         # unpacked electron-builder app in release/
npm run dist:linux|dist:mac|dist:win
npm run rebuild:native
make help            # Makefile: install/dev/dev-server/test/verify/stop/clean/reset-db/reset-data/pack/dist-*
```

- `npm install` runs `postinstall` → `scripts/rebuild-native.cjs`. Tests/`dev:server` must use
  Electron Node (`scripts/run-tests.cjs`/`run-electron-node.cjs`, `ELECTRON_RUN_AS_NODE=1`); build
  backend before `dev:server`/`electron .`. Root tsconfig checks `main/`+`shared/`+`tests/`
  (build: `tsconfig.build.json`, `NodeNext`); frontend has its own lint/format config.

## Frontend conventions

- Prefs (`sevenaseb:preferences`) change only via `lib/preferences.ts`; `PREFERENCES_INIT_SCRIPT`
  pre-paints `lang`/`dir`/`.dark`. Route checks: `normalizePathname`/`isPathActive`; polling screens
  guard stale responses with request ids. Translations live in both `messages/ar.ts` and
  `messages/en.ts` (`MISSING_MESSAGE` doesn't fail builds — inspect output).
- Semantic tokens only (raw hex only in `globals.css`, `lib/theme-palette.ts`,
  `main/window-options.ts`). `AppIcon` masks `public/icons/*.svg` (keep `lib/icon-names.ts` sync);
  `/design` unlisted. Controls default 44px (`min-h-11`; `sm` dense toolbars only); use logical
  spacing (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) for RTL.
- **Auth UI:** token in `localStorage` (`sevenaseb:auth`, `lib/auth-token.ts`); `api-client.ts` adds
  Bearer; `auth-store.ts` owns session/permissions; `AuthGuard` guards `(app)`; `/kds` & `/server`
  use `ServiceAuthGate`/`ServiceHeader`; sidebar filtering is UI only. Screens read currency from
  `/api/store/profile`, not `/api/settings`.

## Backend data, API, and auth conventions

- **Data dirs:** Electron `SEVENASEB_DATA_DIR` or `app.getPath("userData")`; `dev:server` env/`./.data`;
  `resolveDataPaths` → `7aseb.db`, `backups/`, `media/`. JWT secret: `JWT_SECRET` (≥32) or generated
  `<dataDir>/jwt-secret` (0600); never log/expose.
- **Migrations:** add `main/db/migrations/NNNN-name.ts`, append to `MIGRATIONS`; never edit applied
  ones. `schema_migrations` authoritative, `app_meta.schema_version` mirrored; upgrades create
  `pre-migration-*.db` backups; newer DBs throw `DatabaseVersionError`. Test fresh + upgrade.
- **Auth:** bcrypt 10; JWT HS256 (`7aseb-pos`/`7aseb-api`, 12h); `jti` checked in `sessions`, user
  per request; routes `requireAuth` then `requirePermission`. Password change/deactivation revokes
  sessions; last-owner/self-deactivation guarded; master PIN hash at `auth.masterPinHash`.
- **Settings/users/audit:** settings JSON `app.settings` (`settings.view`/`settings.manage` + audit);
  users `staff.view`/`staff.manage` (no hashes; lowercase immutable usernames); audit
  `recordAuditEvent` (no secrets), `GET /api/audit?limit=1..200&beforeId` (`audit.view`).
- **HTTP:** `X-Operation-Id` + `{ error: { code, message, issues?, operationId? } }`;
  `ValidationError`→400 `validation_error`, `ServiceError`→its code, bad JSON→400, oversized→413,
  unknown `/api`→404, rate limit→429 (600/min `/api`, 30/min auth), unhandled→500 (log only).
  Frontend `api-client.ts` (same-origin `/api/`, JSON, operation IDs, bearer, `ApiError`).
- **Catalog:** `0003-catalog`; integer `priceMinor`, `active`/sort; category delete nulls product
  category; product/group delete cascades. `/api/catalog` CRUD/filters, variants, add-ons, images
  (≤5MB data URL → `sharp` WebP ≤800×800 in `media/products/`), CSV ≤2MB transactional
  (`catalog.view`/`catalog.manage`; D-019..D-021).
- **Orders/payments:** `shared/money.ts` + `pricing.ts` integer minor units, 100 bps=1%, half-up
  per order-level calc (D-023..D-028); reject unknown price/total fields; active add-on groups
  enforce bounds. `/api/orders`: list/create/get/patch, items, hold/resume/cancel, payments
  (multi-tender/cash change/auto-complete), zero-total complete, refunds (≤ net paid). Only `open`
  editable; edits/hold/cancel → `409 order_has_payments` while net paid >0; audit `order.*`.
  `orders.view`/`orders.manage` (chef view-only); totals server-side. `/api/payment-methods`,
  `/api/store/profile`.
- **Tables/kitchen:** `0006-tables-kitchen` adds `floors`, `dining_tables`, `orders.table_id` (one
  active order per table), `order_items.kitchen_status` + `kitchen_updated_at` (legacy items →
  `served`). Only `dine_in` holds a table; occupied tables/floors protected (`409 table_occupied`).
  `/api/tables` CRUD (`tables.view`/`tables.manage`; audit `floor.*`/`table.*`). `/api/kitchen`:
  `GET /tickets` (`kitchen.view`) open/paid orders with unserved items; `PATCH
  /tickets/:orderId/items` (`kitchen.manage`, `{itemIds, kitchenStatus}`; `order_not_in_kitchen`)
  audits `kitchen.item_status_changed`. UI `/tables`, POS table selector/`?order=<id>`, `/orders`,
  `/kds` (5s poll), `/server`.
- **Customers/coupons:** `0007-customers` adds `customers` (normalized unique phone, email/notes,
  `active`, `loyalty_points`), `coupons` (unique uppercase code, fixed/percent, min subtotal,
  optional max uses, active), `customer_loyalty_entries`, order customer/coupon/loyalty fields.
  Completed orders earn `floor(totalMinor/100)` points once (zero none; refunds don't reverse).
  `/api/customers` (`customers.view`/`customers.manage`): filtered list + stats, detail + ledger,
  CRUD (delete blocked `customer_has_orders`), `POST /:id/loyalty` signed points + reason (no
  negative). `/api/coupons` (`customers.view` read, `coupons.manage` write): uses open/held/
  completed, CRUD. Orders accept active `customerId`; `POST/DELETE /api/orders/:id/coupon`
  sets/clears order discount on editable open orders (active/min/max/duplicate checks; manual
  discount PATCH → `409 coupon_applied`); coupon delete keeps snapshot. Audit `customer.*`,
  `coupon.*`, `order.coupon_applied|removed`.
- **Reports:** `0008-reports` adds range indexes only. `/api/reports/sales` + `/sales/export`
  (`reports.view`): optional inclusive `from`/`to` in store timezone (default 7 days; invalid/
  reversed/>366 → 400). Completed orders by `completed_at` in `[startUtc,endUtc)` (DST-aware Intl
  midnights); refunds by `created_at`; zero-filled order types/days, payment snapshots, top 10
  products; CSV `sales-report-<from>-to-<to>.csv`. UI `/reports`: summary, daily chart/table,
  breakdowns, presets/custom range, validation, request guard, CSV download.
- **Inventory:** `0009-inventory` adds `suppliers`, `inventory_items` (`stock_milli`, reorder,
  supplier SET NULL), `inventory_movements` (`opening|purchase|adjustment|waste|usage`, signed
  delta, order SET NULL), `product_recipe_items` (unique product+item, qty >0). Integer milli =
  1/1000 unit; status out ≤0, low ≤ reorder (>0), else ok. `/api/inventory` (`inventory.view`
  owner/manager/chef; `inventory.manage` owner/manager): suppliers CRUD/search; items CRUD
  (`openingStockMilli` → `opening` movement; delete blocked `inventory_item_in_use`); manual
  movements purchase/waste positive, adjustment signed nonzero, notes for waste/adjustment, below
  zero → `409 insufficient_stock`; movement filters; recipes list + `PUT /recipes/:productId`
  replace/clear. Paid/zero-total completion deducts recipe qty × item qty as `usage` movements
  (`Order #N`, may go negative); refunds don't restock. Audit `supplier.*`, `inventory.*`; UI
  `/inventory` tabs + dialogs, chef read-only.
- **Packaging/releases:** `electron-builder.yml` builds `release/` (Linux x64 AppImage+deb, macOS
  arm64/x64 dmg+zip, Windows x64 NSIS); UI is `extraResources/frontend-out` (packaged path
  `process.resourcesPath`); icons in `build/` from `assets/`; `asarUnpack` native deps;
  `scripts/release-assets.cjs` creates/verifies `SHA256SUMS*.txt`. CI `ci.yml` runs `npm run
  verify` (Node 24, xvfb); `release.yml` (tag = version, no `v`, or `workflow_dispatch` tag):
  draft → verify → matrix build → asset verify → publish (hyphen = prerelease); optional signing
  secrets `MAC_CERTS`/`MAC_CERTS_PASSWORD` (+ Apple notarization),
  `WINDOWS_CERTS`/`WINDOWS_CERTS_PASSWORD`. `frontend/out`, `frontend/.next`, `*.tsbuildinfo`,
  `.data/`, `release/` are gitignored.

## Current status and phase protocol

- Completed phases **0–10** (foundation → inventory) plus packaging/release automation; see
  `docs/progress.md` and `docs/decisions.md`.
- One phase at a time; no opportunistic future-phase features. Update `docs/progress.md` and
  `docs/decisions.md` when a phase finishes and report verification before moving on.

## Environment and gotchas

- `.env` optional via `process.loadEnvFile`: `PORT`, `KDS_PORT`, `SERVER_APP_PORT`,
  `SEVENASEB_DATA_DIR`, `JWT_SECRET`. Two lockfiles; Next `turbopack.root` pinned to `frontend/`.
  Preload exposes only `window.sevenaseb.getAppInfo()` (`app:info`). `npm run clean` frees ports
  3001–3003. Makefile run targets pass `SEVENASEB_DATA_DIR=$(DATA_DIR)` (default `./.data`);
  `reset-db` stops ports then deletes `7aseb.db*` + `jwt-secret`, `reset-data` deletes `DATA_DIR`
  (both guard unsafe paths). Electron checks: temp `SEVENASEB_DATA_DIR`, expect GUI, kill the real
  Electron child (not `.bin/electron`). Tests use temp DBs, `port: 0`; only `tests/*.test.ts`; DB
  tests need Electron Node.
