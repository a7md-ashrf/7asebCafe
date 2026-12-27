# 7aseb POS agent guide

7aseb is a clean-room, offline-first café/restaurant POS (TypeScript, Electron, Express 5,
Next.js 16 static export, React 19, SQLite via `better-sqlite3`). The project root is this
directory.

## Hard rules

- **Never touch git.** Do not run git commands or edit/delete `.git`, `.gitignore`, `FloCafe/.git`,
  or any VCS metadata. The owner manages source control separately.
- **Never copy FloCafe.** `FloCafe/` is a read-only behavioral reference. Do not import, copy,
  adapt, or include its source, tests, migrations, CSS, strings, translations, docs, or branding.
  It is excluded from all tooling and build scopes. New code must be original.
- **All 7aseb visual assets come from `assets/`** (logos, loaders, favicon, icon SVGs, theme
  tokens). Treat `assets/` and `FloCafe/` as read-only inputs.
- Use the local Node binary: `export PATH="$HOME/.nvm/versions/node/v24.7.0/bin:$PATH"` (Node ≥22.12).

## Layout and boundaries

- `main/` — Electron lifecycle/preload/Express services/build helpers: `db/` (SQLite, migrations,
  backups, data paths, repos), `http/` (service app, operation IDs, errors, rate limits, auth
  middleware, `/media`), `routes/` (auth, users, settings, audit, catalog, orders, payment-methods,
  store, tables, kitchen), `services/` (auth, users, settings, audit, credentials, catalog/*,
  orders/*, payments/*, tables/*, kitchen/*), `security/jwt-secret.ts`, `logging/logger.ts`.
- `shared/` — pure code (no Electron/DOM/React/DB): auth, permissions, settings, catalog, CSV,
  money/pricing, orders/payments, tables, kitchen, errors, ports, CSP.
- `frontend/` — own package/lockfile; static export only. `src/app/(app)/` guarded shell (`/`, `/pos`,
  `/orders`, `/tables`, `/products`, `/settings`, `/staff`, `/audit`, `/design`, `[...slug]`);
  `/setup`, `/login`, standalone `/kds` & `/server` outside. `components/`: `ui/`, `auth/`,
  `catalog/`, `pos/`, `orders/`, `tables/`, `kds/`, `waiter/`, `settings/`, `service/`, `shell/`,
  `providers/`. `lib/`: API clients (auth/users/audit/settings/catalog/orders/payments/store/
  tables/kitchen), `amount.ts`, auth store/token, prefs, navigation, messages, error hooks.
- `tests/` — `node:test` + `tsx` + `supertest` via `scripts/run-tests.cjs`; helpers in `tests/helpers/`.
- `scripts/` — build/test/electron-node/rebuild scripts; `dev-server.js` runs all services.

## Services and entry points

- POS: `main/server.ts` → `:3001` (`PORT`); mounts `/api/auth`, `/api/users`, `/api/settings`,
  `/api/audit`, `/api/catalog`, `/api/orders`, `/api/tables`, `/api/kitchen`, `/api/payment-methods`,
  `/api/store`; serves `/media` + static UI. Electron/`dev-server.js` open DB, load/generate JWT
  secret, share DB/mediaDir/secret, close DB on shutdown.
- KDS `main/kds-server.ts` :3002 (`KDS_PORT`): `/api/auth`, `/api/kitchen`, `/api/store` + `/kds/`
  UI. Server App `main/server-app.ts` :3003 (`SERVER_APP_PORT`): `/api/auth`, `/api/tables`,
  `/api/orders`, `/api/catalog`, `/api/store`, `/media` + `/server/` UI. Both share DB/JWT, bind
  `127.0.0.1` (LAN/pairing deferred); Electron starts POS then auxiliary services best-effort.
- Main builds to `dist/main/index.js`; preload `main/preload.ts`. Window/security policy
  (`contextIsolation`, `sandbox`, no `nodeIntegration`, CSP) must never weaken. Static export
  `frontend/out`: `output: "export"`, `trailingSlash`, `images.unoptimized`, `turbopack.root` pinned.

## Commands (run from project root)

```sh
export PATH="$HOME/.nvm/versions/node/v24.7.0/bin:$PATH"
npm install && npm --prefix frontend install
npm run build               # backend + frontend builds
npm run dev                 # clean ports, build, Electron
npm run dev:server          # POS :3001 + KDS :3002 + Server App :3003
npm run dev:frontend        # Next dev
npm run lint
npm run format
npm run format:check
npm run typecheck
npm test                    # Electron Node; optional test file arg
npm run rebuild:native
npm run verify              # all checks + builds
```

- `npm install` runs `postinstall` → `scripts/rebuild-native.cjs`. Tests/`dev:server` must use
  Electron Node via `scripts/run-tests.cjs`/`run-electron-node.cjs` (`ELECTRON_RUN_AS_NODE=1`);
  build backend before `dev:server`/`electron .`. Root tsconfig checks `main/`+`shared/`+`tests/`
  (build: `tsconfig.build.json`, `NodeNext`); frontend has own lint/format config.

## Frontend conventions

- Prefs (`sevenaseb:preferences`) change only via `lib/preferences.ts`; `PREFERENCES_INIT_SCRIPT`
  pre-paints `lang`/`dir`/`.dark`. Use `normalizePathname`/`isPathActive` for route checks.
- Translations live in both `messages/ar.ts` and `messages/en.ts` (`MISSING_MESSAGE` does not fail
  the build — inspect output).
- Semantic tokens only (never raw hex outside `globals.css`, `lib/theme-palette.ts`,
  `main/window-options.ts`). `AppIcon` renders `public/icons/*.svg` masks; keep `lib/icon-names.ts`
  in sync; `/design` is unlisted.
- Controls default 44px (`min-h-11`; `sm` buttons dense toolbars only). Use logical spacing
  (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) for RTL.
- **Auth UI:** token in `localStorage` (`sevenaseb:auth`, `lib/auth-token.ts`); `api-client.ts` adds
  Bearer. `auth-store.ts` owns session/permissions; `AuthGuard` guards `(app)`; `/kds` & `/server`
  use `ServiceAuthGate`/`ServiceHeader` on their own origins (same DB/secret sessions). Sidebar
  filtering is UI only. Implemented pages (`/pos`, `/orders`, `/tables`, `/settings`, `/staff`,
  `/audit`) are excluded from `PLACEHOLDER_SLUGS` via `IMPLEMENTED_SLUGS`; screens read currency from
  `/api/store/profile`, not `/api/settings`.
- Polling screens use request-id/sequence guards so stale responses never overwrite newer state.

## Backend data, API, and auth conventions

- **Data dirs:** Electron `SEVENASEB_DATA_DIR` or `app.getPath("userData")`; `dev:server` env or
  `./.data`. `resolveDataPaths` gives `7aseb.db`, `backups/`, `media/`. JWT secret: `JWT_SECRET`
  (min 32 chars) or generated `<dataDir>/jwt-secret` (0600); never log/expose it.
- **Migrations:** add `main/db/migrations/NNNN-name.ts`, append to `MIGRATIONS`; never edit applied
  migrations. `schema_migrations` is authoritative, `app_meta.schema_version` mirrors it,
  transactional; existing DBs get `pre-migration-*.db` backups; newer DBs throw
  `DatabaseVersionError` untouched. Add fresh + upgrade tests.
- **Auth:** bcrypt cost 10; JWT HS256 (issuer `7aseb-pos`, audience `7aseb-api`, 12h TTL); `jti`
  checked against `sessions`, user fetched per request. Protected routes: `requireAuth` then
  `requirePermission`. Password change/deactivation revokes sessions; last active owner/
  self-deactivation guarded. Master PIN hash under `auth.masterPinHash` (never exposed).
- **Settings/users/audit:** settings JSON at `app.settings` (GET `settings.view`, PATCH
  `settings.manage` + audit); users list `staff.view`, create/update `staff.manage` (no hashes;
  usernames lowercase/immutable); audit via `recordAuditEvent` (no secrets),
  `GET /api/audit?limit=1..200&beforeId` (`audit.view`, newest first).
- **HTTP:** `X-Operation-Id` + error envelope `{ error: { code, message, issues?, operationId? } }`.
  `ValidationError`→400 `validation_error`; `ServiceError`→its status/code; malformed JSON→400
  `invalid_json`; oversized→413; unknown `/api`→404 `not_found`; rate limit→429 `rate_limited`
  (600/min `/api`, 30/min auth-sensitive); unhandled→500 `internal_error` (log only). Frontend uses
  `api-client.ts` (same-origin `/api/`, JSON, operation IDs, bearer, `ApiError`).
- **Catalog:** `0003-catalog` (categories, products, variants, addon_groups, addons,
  product_addon_groups); integer `priceMinor`, sort ≥0, `active`; category delete nulls product
  category; product/group delete cascades. `/api/catalog`: CRUD + filters (`search`, `categoryId`,
  `active`), variants, add-on assignment, image PUT/DELETE, CSV export/import; `catalog.view`
  reads/exports, `catalog.manage` mutates. Images: data URL ≤5MB → `sharp` WebP ≤800×800 in
  `media/products/<uuid>.webp` served `/media/products/...` (old files deleted on replace/remove/
  delete). CSV `{fileName,csv}` / `{csv}` ≤2MB validated before one transaction. See D-019..D-021.
- **Orders/payments:** pricing in `shared/money.ts` + `pricing.ts` (integer minor units, 100 bps =
  1%, half-up once per order-level calc; line = unit×qty + addon(price×qty)×qty; fixed/percent
  discount capped at subtotal; fixed/percent charges on discounted subtotal with `taxable`; flat
  tax snapshot on discounted subtotal + taxable charges). `shared/orders.ts`/`payments.ts` reject
  unknown price/total fields; active add-on groups enforce required/min/max bounds. `0004-orders` +
  `0005-payments` per D-023..D-028. `/api/orders`: list filters, create/get/
  patch, item add/update/delete, hold/resume/cancel, `POST /:id/payments` (split/multi-tender,
  cash tender/change, auto-completes at zero), `POST /:id/complete` (zero-total), `POST /:id/refunds`
  (completed/open ≤ net paid). Only `open` editable; edits/hold/cancel → `409 order_has_payments`
  while net paid > 0 (refunds restore). Transitions `open→held`, `held→open`, `open|held→cancelled`,
  `open→completed`; history + audit `order.*`. `orders.view` read / `orders.manage` write (chef
  view-only); server resolves active catalog, recomputes totals transactionally.
  `/api/payment-methods` (list `orders.view`, manage `settings.manage`), `/api/store/profile`
  (any auth display-safe store fields).
- **Tables/kitchen:** `0006-tables-kitchen` adds `floors`, `dining_tables`, `orders.table_id`
  (SET NULL; partial unique index one active `open|held` order per table), `order_items.kitchen_status`
  (`pending|preparing|ready|served`) + `kitchen_updated_at` (legacy completed/cancelled items become
  `served`). Only `dine_in` holds an active table; type change away clears it; tables with active
  orders can't be deactivated/deleted, floors with active orders can't be deleted; conflicts →
  `409 table_occupied`. `/api/tables` CRUD (`tables.view`/`tables.manage`, audit `floor.*`/`table.*`)
  returns derived status + active order. `/api/kitchen`: `GET /tickets` (`kitchen.view`) oldest-first
  open **and paid** orders with ≥1 non-served item (held/cancelled excluded; paid stays until served;
  new items reappear pending); `PATCH /tickets/:orderId/items` (`kitchen.manage`, `{itemIds,
  kitchenStatus}`) validates ownership/state (`order_not_in_kitchen`), audits
  `kitchen.item_status_changed`, returns `{ticket|null}`. UI: `/tables`, `/pos` table selector +
  `?order=<id>` load/resume, `/orders` table + kitchen badges, `/kds` 3-column board (5s polling),
  `/server` waiter app (table picker/menu/item dialog/hold/cancel, no payments).

## Current status and phase protocol

- Completed: **Phase 0** (foundation), **1** (design/shell), **2** (data/settings/backups), **3**
  (setup/auth/roles/audit), **4** (catalog/images/CSV), **5** (pricing/orders), **6** (payments/POS/
  checkout), **7** (tables/KDS/waiter app). See `docs/progress.md` and `docs/decisions.md`.
- Next: **Phase 8** (customers).
- One phase at a time; no opportunistic future-phase features. Update `docs/progress.md` and
  `docs/decisions.md` when a phase finishes and report verification before moving on.

## Environment and gotchas

- `.env` optional via `process.loadEnvFile`: `PORT`, `KDS_PORT`, `SERVER_APP_PORT`,
  `SEVENASEB_DATA_DIR`, `JWT_SECRET`.
- Two lockfiles; Next `turbopack.root` pinned to `frontend/`. Preload exposes only
  `window.sevenaseb.getAppInfo()` (`app:info`); keep it minimal.
- `npm run clean` frees ports 3001–3003 (`lsof`/`netstat`).
- Electron checks: temp `SEVENASEB_DATA_DIR`, expect GUI, kill the real Electron child (not
  `.bin/electron`). Tests use temp/in-memory DBs and `port: 0`; `tests/*.test.ts` only (helpers not
  discovered), DB tests need Electron Node; rerun `npm run rebuild:native` if needed.
