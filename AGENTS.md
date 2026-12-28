# 7aseb POS agent guide

7aseb is a clean-room, offline-first café/restaurant POS (TypeScript, Electron, Express 5,
Next.js 16 static export, React 19, SQLite via `better-sqlite3`). Root is this directory.

## Hard rules

- **Never touch git** (no git commands; never edit `.git`, `.gitignore`, `FloCafe/.git` or VCS
  metadata); owner manages source control.
- **Never copy FloCafe.** `FloCafe/` is a read-only behavioral reference; do not import, copy, adapt
  or include its source, tests, migrations, CSS, strings, translations, docs, or branding. It is
  excluded from tooling/build; new code must be original.
- **All 7aseb visual assets come from `assets/`** (logos, loaders, favicon, icon SVGs, theme
  tokens); treat `assets/` and `FloCafe/` as read-only inputs.
- Use local Node: `export PATH="$HOME/.nvm/versions/node/v24.7.0/bin:$PATH"` (≥22.12).

## Layout and boundaries

- `main/` — Electron lifecycle/preload/Express/build helpers: `db/` (SQLite, migrations, backups,
  repos), `http/` (service app, errors, rate limits, auth middleware, `/media`), `routes/` +
  `services/` (per-domain: auth, users, settings, audit, catalog, orders, payments, store, tables,
  kitchen, customers, coupons, reports, inventory), `security/`, `logging/`.
- `shared/` — pure code (no Electron/DOM/React/DB): auth, permissions, settings, catalog, CSV,
  money/pricing, orders/payments, tables, kitchen, customers/coupons, reports, inventory, errors,
  ports, CSP.
- `frontend/` — own package/lockfile, static export only. `src/app/(app)/` guarded shell (`/`,
  `/pos`, `/orders`, `/tables`, `/customers`, `/reports`, `/products`, `/inventory`, `/settings`,
  `/staff`, `/audit`, `/design`); `/setup`, `/login`, `/kds`, `/server` outside. `components/`:
  `ui/`, `auth/`, `catalog/`, `pos/`, `orders/`, `tables/`, `customers/`, `reports/`, `inventory/`,
  `kds/`, `waiter/`, `settings/`, `service/`, `shell/`, `providers/`. `lib/`: API clients,
  amount/date/quantity helpers, auth store/token, prefs, navigation, messages, error hooks.
- `tests/` (`node:test` + `tsx` + `supertest` via `scripts/run-tests.cjs`, helpers in
  `tests/helpers/`) and `scripts/` (build/test/electron-node/rebuild; `dev-server.js`).

## Services and entry points

- POS: `main/server.ts` → `:3001` (`PORT`); mounts auth, users, settings, audit, catalog, orders,
  tables, kitchen, payment-methods, store, customers, coupons, reports, inventory APIs; serves
  `/media` + static UI. Electron/`dev-server.js` share DB/mediaDir/JWT secret and close DB on
  shutdown.
- KDS `main/kds-server.ts` :3002 (`KDS_PORT`): auth, kitchen, store + `/kds/`. Server App
  `main/server-app.ts` :3003 (`SERVER_APP_PORT`): auth, tables, orders, catalog, customers, store,
  `/media` + `/server/`. Both share DB/JWT, bind `127.0.0.1` (LAN/pairing deferred); Electron starts
  POS then auxiliary services best-effort.
- `dist/main/index.js` built from `main/`; preload `main/preload.ts`. Window/security policy
  (`contextIsolation`, `sandbox`, no `nodeIntegration`, CSP) must never weaken. Static export
  `frontend/out`: `output: "export"`, `trailingSlash`, `images.unoptimized`, `turbopack.root` pinned.

## Commands (run from project root)

```sh
npm install && npm --prefix frontend install
npm run dev          # build + clean ports + Electron
npm run dev:server   # POS :3001 + KDS :3002 + Server App :3003
npm run dev:frontend # Next dev
npm run build        # backend + frontend builds
npm run lint && npm run format && npm run format:check && npm run typecheck
npm test             # Electron Node; optional test file arg
npm run rebuild:native
npm run verify       # all checks + builds
```

- `npm install` runs `postinstall` → `scripts/rebuild-native.cjs`. Tests/`dev:server` must use
  Electron Node (`scripts/run-tests.cjs`/`run-electron-node.cjs`, `ELECTRON_RUN_AS_NODE=1`); build
  backend before `dev:server`/`electron .`. Root tsconfig checks `main/`+`shared/`+`tests/`
  (build: `tsconfig.build.json`, `NodeNext`); frontend has its own lint/format config.

## Frontend conventions

- Prefs (`sevenaseb:preferences`) change only via `lib/preferences.ts`; `PREFERENCES_INIT_SCRIPT`
  pre-paints `lang`/`dir`/`.dark`. Route checks use `normalizePathname`/`isPathActive`; polling
  screens guard stale responses with request ids. Translations live in both `messages/ar.ts` and
  `messages/en.ts` (`MISSING_MESSAGE` doesn't fail builds — inspect output).
- Semantic tokens only (raw hex only in `globals.css`, `lib/theme-palette.ts`,
  `main/window-options.ts`). `AppIcon` masks `public/icons/*.svg` (keep `lib/icon-names.ts` sync);
  `/design` unlisted. Controls default 44px (`min-h-11`; `sm` dense toolbars only); logical spacing
  (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) for RTL.
- **Auth UI:** token in `localStorage` (`sevenaseb:auth`, `lib/auth-token.ts`); `api-client.ts` adds
  Bearer; `auth-store.ts` owns session/permissions; `AuthGuard` guards `(app)`; `/kds` & `/server`
  use `ServiceAuthGate`/`ServiceHeader`; sidebar filtering is UI only. All sidebar modules are
  implemented; screens read currency from `/api/store/profile`, not `/api/settings`.

## Backend data, API, and auth conventions

- **Data dirs:** Electron `SEVENASEB_DATA_DIR` or `app.getPath("userData")`; `dev:server` env/`./.data`;
  `resolveDataPaths` → `7aseb.db`, `backups/`, `media/`. JWT secret: `JWT_SECRET` (≥32) or
  generated `<dataDir>/jwt-secret` (0600); never log/expose.
- **Migrations:** add `main/db/migrations/NNNN-name.ts`, append to `MIGRATIONS`; never edit applied
  ones. `schema_migrations` authoritative, `app_meta.schema_version` mirrors it; upgrades create
  `pre-migration-*.db` backups; newer DBs throw `DatabaseVersionError`. Test fresh + upgrade.
- **Auth:** bcrypt 10; JWT HS256 (`7aseb-pos`/`7aseb-api`, 12h); `jti` checked in `sessions`, user
  loaded per request. Routes use `requireAuth` then `requirePermission`. Password change/
  deactivation revokes sessions; last active owner/self-deactivation guarded. Master PIN hash at
  `auth.masterPinHash` (never exposed).
- **Settings/users/audit:** JSON settings at `app.settings` (GET `settings.view`, PATCH
  `settings.manage` + audit); users list `staff.view`, create/update `staff.manage` (no hashes;
  usernames lowercase/immutable); audit via `recordAuditEvent` (no secrets),
  `GET /api/audit?limit=1..200&beforeId` (`audit.view`).
- **HTTP:** `X-Operation-Id` + `{ error: { code, message, issues?, operationId? } }`;
  `ValidationError`→400 `validation_error`, `ServiceError`→its code, bad JSON→400, oversized→413,
  unknown `/api`→404, rate limit→429 (600/min `/api`, 30/min auth), unhandled→500 (log only).
  Frontend `api-client.ts` (same-origin `/api/`, JSON, operation IDs, bearer, `ApiError`).
- **Catalog:** `0003-catalog` tables; integer `priceMinor`, sort ≥0, `active`; category delete
  nulls product category; product/group delete cascades. `/api/catalog` CRUD/filters (`search`,
  `categoryId`, `active`), variants, add-on assignment, images (data URL ≤5MB → `sharp` WebP
  ≤800×800 in `media/products/`), CSV export/import ≤2MB transactional; `catalog.view`/
  `catalog.manage` (D-019..D-021).
- **Orders/payments:** `shared/money.ts` + `pricing.ts` integer minor units, 100 bps=1%, half-up
  once per order-level calc (fixed/percent discount/charge, flat tax snapshot; D-023..D-028);
  parsers reject unknown price/total fields; active add-on groups enforce bounds. `/api/orders`:
  list filters, create/get/patch, items, hold/resume/cancel, `POST /:id/payments` (split/multi-
  tender, cash tender/change, auto-complete), `POST /:id/complete` (zero-total), `POST /:id/refunds`
  (completed/open ≤ net paid). Only `open` editable; edits/hold/cancel → `409 order_has_payments`
  while net paid >0. Transitions `open→held`, `held→open`, `open|held→cancelled`, `open→completed`;
  audit `order.*`. `orders.view`/`orders.manage` (chef view-only); totals server-side.
  `/api/payment-methods` (list `orders.view`, manage `settings.manage`), `/api/store/profile`.
- **Tables/kitchen:** `0006-tables-kitchen` adds `floors`, `dining_tables`, `orders.table_id` (SET
  NULL; one active order per table), `order_items.kitchen_status` + `kitchen_updated_at` (legacy
  completed/cancelled → `served`). Only `dine_in` holds a table; type change clears it; occupied
  tables/floors can't be deactivated/deleted (`409 table_occupied`). `/api/tables` CRUD
  (`tables.view`/`tables.manage`; audit `floor.*`/`table.*`) returns status + active order.
  `/api/kitchen`: `GET /tickets` (`kitchen.view`) open/paid orders with unserved items; `PATCH
  /tickets/:orderId/items` (`kitchen.manage`, `{itemIds, kitchenStatus}`) validates state
  (`order_not_in_kitchen`), audits `kitchen.item_status_changed`. UI `/tables`, POS table selector
  + `?order=<id>`, `/orders` badges, `/kds` (5s poll), `/server`.
- **Customers/coupons:** `0007-customers` adds `customers` (unique normalized phone, email/notes,
  `active`, `loyalty_points`), `coupons` (unique uppercase code, fixed/percent, min subtotal,
  optional max uses, `active`), `customer_loyalty_entries`, order customer/coupon/loyalty columns.
  Completed orders with a customer earn `floor(totalMinor/100)` points once (zero none; refunds
  don't reverse). `/api/customers` (`customers.view`/`customers.manage`): search/active list +
  stats, detail + ledger, CRUD (delete blocked `customer_has_orders`), `POST /:id/loyalty` signed
  points + reason (no negative). `/api/coupons` (`customers.view` read, `coupons.manage` write):
  uses over open/held/completed, CRUD. Orders accept active `customerId`; `POST/DELETE
  /api/orders/:id/coupon` sets/clears the discount on editable open orders (active/min-subtotal/
  max-uses/duplicate checks; manual discount PATCH → `409 coupon_applied`); coupon delete keeps
  snapshot. Audit `customer.*`, `coupon.*`, `order.coupon_applied|removed`.
- **Reports:** `0008-reports` adds range indexes only. `/api/reports/sales` + `/sales/export`
  (`reports.view`): optional inclusive `from`/`to` in store timezone (default 7 days; invalid/
  reversed/>366 → 400). Completed orders by `completed_at` in `[startUtc,endUtc)` (DST-aware Intl
  midnights); refunds by `created_at`; zero-filled types/days, payment snapshots, top 10 products;
  export `{fileName:"sales-report-<from>-to-<to>.csv", csv}`. UI `/reports`: summary, daily chart/
  table, breakdowns, presets/custom range, validation, request guard, CSV download.
- **Inventory:** `0009-inventory` adds `suppliers`, `inventory_items` (`stock_milli`, reorder level,
  supplier SET NULL), `inventory_movements` (`opening|purchase|adjustment|waste|usage`, signed
  delta, order SET NULL), `product_recipe_items` (unique product+item, qty >0). Quantities are
  integer milli (1/1000 unit); status out ≤0, low ≤ reorder (>0), else ok. `/api/inventory`
  (`inventory.view` owner/manager/chef; `inventory.manage` owner/manager): suppliers CRUD/search/
  active; items CRUD (`openingStockMilli` creates opening movement; delete blocked
  `inventory_item_in_use`); manual movements purchase/waste positive, adjustment signed nonzero,
  waste/adjustment need note, below zero → `409 insufficient_stock`; movements filters; recipes
  list + `PUT /recipes/:productId` full replace/clear. Order completion (paid or zero-total)
  deducts recipe qty × item qty as `usage` movements (`Order #N`, may go negative); refunds don't
  restock. Audit `supplier.*`, `inventory.*`. UI `/inventory` tabs + dialogs; chef read-only.

## Current status and phase protocol

- Completed: **Phase 0** (foundation), **1** (design/shell), **2** (data/settings/backups), **3**
  (setup/auth/roles/audit), **4** (catalog/images/CSV), **5** (pricing/orders), **6** (payments/POS/
  checkout), **7** (tables/KDS/waiter), **8** (customers/loyalty/coupons), **9** (reports), **10**
  (inventory/recipes/suppliers). See `docs/progress.md` and `docs/decisions.md`.
- Next: none planned (all sidebar modules implemented).
- One phase at a time; no opportunistic future-phase features. Update `docs/progress.md` and
  `docs/decisions.md` when a phase finishes and report verification before moving on.

## Environment and gotchas

- `.env` optional via `process.loadEnvFile`: `PORT`, `KDS_PORT`, `SERVER_APP_PORT`,
  `SEVENASEB_DATA_DIR`, `JWT_SECRET`. Two lockfiles; Next `turbopack.root` pinned to `frontend/`.
  Preload exposes only `window.sevenaseb.getAppInfo()` (`app:info`).
- `npm run clean` frees ports 3001–3003. Electron checks: temp `SEVENASEB_DATA_DIR`, expect GUI,
  kill the real Electron child (not `.bin/electron`). Tests use temp DBs, `port: 0`; only
  `tests/*.test.ts`; DB tests need Electron Node.
