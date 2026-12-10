# Migration Plan: `commerce-starter` → `pocket-medusa`

This document tracks the migration of **`commerce-starter`** (Medusa v2 `@medusajs/medusa` `2.23.2` + `@medusajs/dashboard` + Next.js 16) into **`pocket-medusa`** (PocketBase + PocketPages + Vue 3 + DaisyUI), including **what is completed**, **what the next changes should be**, and **design considerations**.

---

## 1. Completed in Current Milestone

### Database & Repository (`pb_migrations/`, `pb_hooks/pages/utils/pb_store.js`)
- Added migrations `1796000005` through `1796000009` for:
  - `store_settings`, `store_sales_channels`, `store_api_keys`, `store_tax_regions`
  - `store_stock_locations`, `store_inventory_items`, `store_reservations`, `store_shipping_profiles`, `store_shipping_options`
  - `store_customer_groups`, `store_price_lists`, `store_product_types`, `store_tags`
  - `store_draft_orders`, `store_returns`, `store_return_reasons`, `store_refund_reasons`
  - `store_campaigns`, plus additive fields on `store_promotions`, `store_products`, `store_categories`, and `store_customers`.
- Added generic and domain-specific CRUD helpers in `pb_store.js`.

### Medusa Admin Portal (`pb_hooks/pages/admin/`, `pb_hooks/pages/api/admin/`, `pb_public/js/admin.js`)
- Added `pb_hooks/pages/admin/[...slug].ejs` and `history.pushState` / `popstate` routing so `/admin/*` deep links work on refresh.
- Implemented grouped Medusa sidebar navigation and UI views/modals for:
  - **Orders**: Dedicated `/admin/orders/:id` detail page with partial fulfillments (`fulfill_items`, `ship_fulfillment`, `deliver_fulfillment`, `cancel_fulfillment`), partial refunds with reasons/notes, returns/exchanges/claims creation & receiving, and activity timeline.
  - **Draft Orders**: `/admin/draft-orders` CRUD + conversion to `store_orders`.
  - **Returns & Claims**: `/admin/returns` list + receive/cancel actions.
  - **Catalog**: Dedicated `/admin/products/:id` detail page with option matrix variant generator, Collections, Categories (with parent ID), and **Price Lists** (`/admin/price-lists`).
  - **Inventory**: **Inventory Items**, **Reservations**, and **Stock Locations**.
  - **Customers & Marketing**: Customer create/edit/delete, **Customer Groups**, rich **Promotions** (`percentage`, `fixed`, `free_shipping`, `buy_get`, automatic, min subtotal, usage limit), and **Campaigns**.
  - **Settings**: **Store Settings**, **Tax Regions**, **Sales Channels**, **Shipping Options**, **Return & Refund Reasons**, **API Keys**, and **Product Types & Tags**.

### Storefront & Core Engine (`pb_hooks/pages/utils/medusa.js`, `tests/admin.test.js`)
- Dynamic `store_tax_regions` lookup in `recalculateCart` (falls back to `0.08` when unconfigured).
- Support for `fixed`, `buy_get`, and `min_subtotal` promotions in cart totals.
- Typo-tolerant fuzzy search (edit distance `<= 1`) in `listProducts`.
- Expanded `tests/admin.test.js` and `tests/store.test.js` (24/24 tests passing).
- Wired active `store_price_lists` (`sale`/`override`, `starts_at`/`ends_at`, `customer_group_ids`), `store_shipping_options` (with `service_zone_countries` & `min_subtotal`), upfront stock validation, `store_reservations` creation on checkout, and `receiveAdminReturn` restocking.
- Implemented storefront min/max price-range filtering, DaisyUI `skeleton` loading states, variant-linked image switching on PDP, and `/admin/regions` store policy metadata editing (`return_window_days`, `free_returns`, shipping/handling/transit windows).
- Fixed PocketPages `/api/store/products` route shadowing (`[handle]/index.ejs`) and `CatalogView` filter-state syncing across Vue Router transitions.

---

## 2. What the Next Changes Should Be (Prioritized)

### Next Change 1: Real Payment Provider Integration (Stripe & Adyen + Webhooks)
- **Gap**: `api/store/payment-providers` advertises `pp_stripe_stripe` and `pp_adyen_adyen`, and `api/payment-return/index.ejs` exists, but `CheckoutView` (`pb_public/js/app.js`) and `medusa.js` only process `pp_system_default`. Also note `listPaymentProviders` in `medusa.js` currently checks `process?.env?.NEXT_PUBLIC_ADYEN_CLIENT_KEY` (a leftover Next.js env var from `commerce-starter`) instead of `ADYEN_CLIENT_KEY` (from `.env.example`) via a Goja-safe env helper.
- **What to do**:
  1. Server-side (`medusa.js` / `api/store/checkout`): When `STRIPE_SECRET_KEY` is set, use PocketBase's `$http.send()` to create/update a Stripe PaymentIntent (`https://api.stripe.com/v1/payment_intents`) and return `client_secret` on `payment_session`. Similarly, support Adyen `/sessions` when `ADYEN_API_KEY` + `ADYEN_MERCHANT_ACCOUNT` are set.
  2. Client-side (`pb_public/js/app.js`): Dynamically load Stripe.js / Adyen Web SDK only when `STRIPE_PUBLISHABLE_KEY` or `ADYEN_CLIENT_KEY` is present in `appConfig` and the user selects that provider in `CheckoutView`.
  3. Verify `api/payment-return/index.ejs` confirms the PaymentIntent / Adyen session before calling `completeCart`, and add idempotent webhook endpoints (`api/webhooks/stripe`, `api/webhooks/adyen`) so orders still finalize if the customer closes the browser before redirecting back.

### Next Change 2: Product Media Upload & Price List Row Editor
- **Gap**: `store_products.gallery` (file field) was added in `1796000009`, but `/admin/products/:id` only accepts a `thumbnail` URL string. In addition, the `editingPriceList` modal in `pb_public/js/admin.js` only edits `title`, `type`, `status`, and `description`—it lacks UI controls for `starts_at`, `ends_at`, `customer_group_ids`, and `prices` rows (`variant_id`, `currency_code`, `amount`).
- **What to do**:
  1. Add an upload endpoint (`api/admin/uploads/index.ejs` or `multipart/form-data` support in `api/admin/products/index.ejs`) that attaches files to `store_products.gallery` and returns `/api/files/store_products/<recordId>/<filename>`.
  2. Add drag-and-drop / file picker UI in `/admin/products/:id` to upload, reorder, and set `thumbnail` from `gallery`.
  3. Add schedule (`starts_at`/`ends_at`), `customer_group_ids` multi-select, and variant `prices` row editor to the `/admin/price-lists` modal.

### Next Change 3: Admin Users, Audit Logs & Order Address Editing UI
- **Gap**: Admin auth only uses PocketBase `_superusers` or a single `ADMIN_EMAIL` env var; `update_addresses` is already implemented in `pb_hooks/pages/utils/admin.js` (`updateAdminOrder`), but `/admin/orders/:id` doesn't have an inline "Edit Addresses / Email" modal yet.
- **What to do**:
  1. Add inline "Edit Email / Shipping Address" modal on `/admin/orders/:id`.
  2. Add `/admin/settings/users` (list/create/delete `_superusers` or invited staff), `/admin/settings/workflows` (view recent order/return events), and `/admin/settings/profile` (change theme/password).

### Next Change 4: Storefront Auth Polish, Transactional Emails & Demo Seed
- **Gap**: Email verification generates a token in `store_customers`, and order transfers generate `transfer_url`, but neither sends an email; there is no Forgot/Reset Password flow; and there is no bulk demo product seeder equivalent to `commerce-starter/apps/backend/src/scripts/seed-demo-products.ts`.
- **What to do**:
  1. Wire `$app.newMailClient()` in `medusa.js` (guarded when SMTP is configured) for verification emails, password reset tokens, order confirmations, and order transfer invitations.
  2. Add `/account/forgot-password` and `/account/reset-password` views in `pb_public/js/app.js`.
  3. Add a deterministic 50-product demo seed script (matching `seed-demo-products.ts` in `commerce-starter`) so storefront pagination, option facets, and collections can be tested at realistic scale.

### Next Change 5: Remaining Storefront i18n & Optional `/:countryCode/` Routing
- **Gap**: `/api/store/locales` and `LocaleSelector` switch locale metadata, but UI copy is English-only (no translation dictionary), and routes do not use a `/:countryCode/` URL prefix (handled via region cookie/selector instead).
- **What to do**:
  1. Wire `STORE_LOCALES` to a lightweight client/SSR translation dictionary if multi-language UI copy is needed.
  2. Optionally add `/:countryCode/` routing middleware if strict URL parity with Next.js `commerce-starter` is required.

### Next Change 6: Production Hardening, Transactions & Live E2E Tests
- **Gap**: `tests/admin.test.js` and `tests/store.test.js` test JS helpers with in-memory/mocked state rather than live PocketBase HTTP routes and migrations; checkout and promotion usage updates are not wrapped in SQLite transactions; `process.env` is referenced directly in a few places; and some tokens (e.g., `transfer_token`) use `Math.random()`.
- **What to do**:
  1. Introduce a shared `getEnv(key, fallback)` helper checking `$os.getenv(key)` first and `process.env[key]` second.
  2. Wrap `completeCart` (inventory deduction, reservation creation, promo `usage_count` increment, order creation, cart deletion) in `$app.runInTransaction(...)`.
  3. Replace `Math.random()` token generation with `$security.randomString(...)` (Goja) / `crypto.randomBytes` (Node), and add idempotency keys on checkout/order completion.
  4. Add an automated PocketBase boot + HTTP smoke test (`tests/e2e-pb.test.js`) that runs migrations on a fresh temp `--dir` and exercises `/api/store/*` and `/api/admin/*`.

### Next Change 7: Standalone Application Cleanup (Decouple from `pocket-blog` & `commerce-starter`)
- **Gap**: `pocket-medusa` was bootstrapped from `pocket-blog` and still contains legacy non-store migrations/artifacts (`climbing_logs`, `blogposts` migrations `1776990211`–`1782355440`, `pb_hooks/pages/utils/pocket.js`), `AGENTS.md` still references `pocket-blog`, and `package.json` still has `pocket-blog` repository metadata and a `push2` script referencing `my-blog`.
- **What to do**:
  1. Remove or archive `climbing_logs` migrations/data and any unused `pocket-blog` helpers in `pocket.js` (or explicitly keep `blogposts` only if used for content-driven commerce).
  2. Update `AGENTS.md`, `package.json` (`repository`, `keywords`, `scripts`), and `README.md` so `pocket-medusa` is cleanly documented and deployable as a standalone e-commerce application with zero dependency on `commerce-starter/`.
  3. Verify a clean boot (`rm -rf pb_data && npm run build && npm test && npm run start`) succeeds standalone.

### Planned Database Migrations (`pb_migrations/`)
- **Required for Remaining Parity**:
  1. `1796000010_store_auth_hardening.js` (**Next Change 4**): Add `reset_token` (text, indexed) and `reset_expires_at` (text) to `store_customers` for `/account/forgot-password` and `/account/reset-password`.
  2. `1796000011_store_payments_idempotency.js` (**Next Changes 1 & 6**): Add `idempotency_key` and `payment_intent_id` (unique/indexed text fields) to `store_orders` and create `store_webhook_events` (`event_id` unique, `provider`, `type`, `payload`, `processed_at`) to prevent duplicate orders from retried Stripe/Adyen webhooks or double-submits.
  3. `1796000012_store_audit_logs.js` (**Next Change 3**): Create `store_audit_logs` (`actor`, `action`, `resource_type`, `resource_id`, `summary`, `metadata`) for `/admin/settings/workflows` cross-resource audit history.
  4. **Legacy Cleanup (`Next Change 7`)**: Remove `climbing_logs` migrations (`1781063373`, `1781063374`, `1782355418`)—and `blogposts` if not used for content-driven commerce—with a cleanup migration if upgrading an existing `pb_data`.
- **Optional / Post-Parity Migrations**:
  - `store_stock_alerts` (`email`, `product_id`, `variant_id`, `notified_at`) for back-in-stock notifications.
  - `store_analytics_events` (`event`, `product_id`, `cart_id`, `metadata`) for local storefront funnel metrics in `/admin/overview`.
  - *(Note: The 50-product demo seeder in Next Change 4 should remain a CLI/HTTP script like `scripts/seed-demo-products.mjs`, not an auto-running `pb_migrations/` file, so production databases are not auto-seeded.)*

---

## 3. Thoughts, Considerations & Ideas

### Architectural Reflection: `commerce-starter` vs `pocket-medusa`
- **What we gain by collapsing the stack**: `commerce-starter` is a Turborepo monorepo (`apps/backend` Medusa v2 + PostgreSQL + `apps/storefront` Next.js 16) requiring separate processes, CORS/publishable-key plumbing, and API round-trips between frontend and backend. Moving to PocketBase + PocketPages + Vue 3 eliminates the network hop for SSR pages (EJS templates call `medusa.js` directly in-process), bundles admin + storefront + database + file storage into one deployable unit, and keeps ops simple.
- **What we have to be deliberate about**: Medusa v2 gives you workflows with compensation/rollback, typed MikroORM entities, and an event bus out of the box. In `pocket-medusa`, we own those guarantees ourselves—especially around transactions, inventory consistency, and keeping `medusa.js` / `admin.js` maintainable as feature parity grows.

### Key Technical Considerations
1. **Unify Goja (`$os.getenv`) vs Node (`process.env`) Access**:
   - `medusa.js` and `admin.js` run in PocketBase's Goja JSVM in production and Node.js in `node --test`. Using `process.env` directly (such as `NEXT_PUBLIC_ADYEN_CLIENT_KEY` currently in `listPaymentProviders`) is brittle in Goja. Introduce a single `getEnv(key, fallback)` helper in `pb_hooks/pages/utils/constants.js` or `http.js` that checks `$os.getenv(key)` first and `process.env[key]` second.
2. **Modularizing `app.js`, `admin.js`, and `medusa.js`**:
   - `pb_public/js/app.js` (~1,920 lines), `pb_public/js/admin.js` (~2,170 lines), `pb_hooks/pages/utils/medusa.js` (~1,590 lines), and `admin.js` (~1,395 lines) are approaching the size where single-file edits become error-prone.
   - Splitting `admin.js` / `app.js` into domain files (e.g., orders, catalog, settings) and updating `scripts/build-js.mjs` to bundle via esbuild (instead of relying solely on the `/template:\s*`([\s\S]*?)`,/g` regex) would eliminate the "no nested backticks" footgun and make templates much easier to maintain.
3. **Single Source of Truth for Inventory**:
   - Right now stock lives on `store_products.variants` (JSON) *and* `store_inventory_items` / `store_reservations`. Before wiring reservations into checkout, decide whether `store_inventory_items` is the canonical stock ledger (with `variant.inventory_quantity` synced as a denormalized read cache) or vice versa—having two un-synced stock numbers will cause drift during partial fulfillments and returns.
4. **SQLite Write Serialization & Idempotency**:
   - Unlike PostgreSQL in `commerce-starter`, SQLite serializes writes. Keep `$app.runInTransaction` blocks short and focused (no external `$http.send()` calls to Stripe/Adyen *inside* a DB transaction!). Call Stripe/Adyen first, then open the transaction to record the order and decrement stock, keyed by an `idempotency_key` / `payment_intent_id`.

### Nice-to-Haves & Post-Parity Enhancements (Beyond `commerce-starter`)
- **PocketBase Realtime Admin Feed**: Use PocketBase's built-in SSE (`/api/realtime`) in `/admin` so new orders, low-stock alerts, and return requests appear live in the dashboard without manual refresh or polling.
- **Content-Driven Commerce (Blog + Store Synergy)**: Because `pocket-medusa` already shares a PocketBase instance with `blogposts`, add a lightweight shortcode or product-embed block so blog posts/guides can render live-priced `ProductCard` / one-click `/cart/add` buttons directly inside editorial content.
- **Agentic Commerce (`/ucp`) Alignment**: `pocket-medusa` already includes `.well-known/ucp`, `/ucp/v1/*`, and `/ucp/mcp` endpoints—a major differentiator over `commerce-starter`. Keep `ucp.js` aligned with active `store_price_lists` and `store_shipping_options` so AI shopping agents see the exact same sale prices and shipping rates as human shoppers.
- **Printable Invoices & Packing Slips**: Add a clean print-CSS `/admin/orders/:id/invoice` and `/order/:id/receipt` view for order receipts and warehouse packing slips.
- **CSV / JSON Export & Import**: Add one-click CSV export for Orders, Customers, and Products in `/admin` plus bulk CSV product/inventory import.
- **Customer Wishlist & Back-in-Stock Alerts**: Allow signed-in customers to save favorite products (`store_customers.metadata.wishlist`) and subscribe to restock notifications when `inventory_quantity` transitions from `0` to `> 0`.
- **PWA Offline & Asset Caching Polish**: Expand `pb_public/sw.js` with stale-while-revalidate caching for product thumbnails and static shell assets.
- **Storefront Analytics & Conversion Funnel**: Add privacy-safe server-side event tracking (product views, add-to-cart, checkout started, order completed) surfaced in `/admin/overview` alongside GA4 Measurement Protocol support.

---

## 4. Design Considerations & Notes

1. **Vue Template Precompilation (`scripts/build-js.mjs`)**
   - `build-js.mjs` extracts templates using `/template:\s*`([\s\S]*?)`,/g` and compiles them with `@vue/compiler-dom`.
   - **Rule**: Never put nested backticks (`` ` ``) inside any `template:` string in `pb_public/js/admin.js`, `components.js`, or `app.js`, or the regex will truncate the template and break the build.
2. **PocketBase JSVM (`goja`) Compatibility**
   - All code in `pb_hooks/` runs inside PocketBase's embedded Goja JS runtime (not Node.js) in production, while `tests/*.test.js` run in Node.js.
   - **Rule**: Guard any Node-specific APIs (`Buffer`, `crypto`, `process.env`) with `typeof` checks and prefer PocketBase globals (`$app`, `$security`, `$http`, `$os`) when available.
3. **Backwards Compatibility & Demo Fallback**
   - `medusa.js` supports both PocketBase `$app` persistence and in-memory `getDemoState()` fallback (used by unit tests and stateless previews). Any new pricing/shipping/tax logic in `medusa.js` must gracefully fall back when `app` is `null` or when a new collection is empty.
4. **Verification Checklist**
   - After any edit: run `npm run build && npm run check && npm test`.
   - Periodically test a clean PocketBase boot (`rm -rf pb_data && npm run dev`) to verify all `pb_migrations/1796000001`–`1796000009` apply cleanly on an empty database.
