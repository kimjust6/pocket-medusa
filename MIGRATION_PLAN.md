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
- Expanded `tests/admin.test.js` (all 22 tests across `admin.test.js` and `store.test.js` passing).

---

## 2. What the Next Changes Should Be (Prioritized)

### Next Change 1: Wire `store_price_lists` & `store_shipping_options` into Storefront Pricing & Checkout
- **Gap**: `store_price_lists` and `store_shipping_options` can be managed in `/admin`, but `pb_hooks/pages/utils/medusa.js` (`listProducts`, `getProductByHandle`, `recalculateCart`, `listShippingOptions`) still uses `variant.base_price_usd * region.rate` and hardcoded shipping options (`so_standard`, `so_express`).
- **What to do**:
  1. In `medusa.js`, resolve active `store_price_lists` (`status === "active"`, within `starts_at`/`ends_at`, matching customer's `group_ids` if set) and apply `sale` / `override` prices per `variant_id` + `currency_code`.
  2. Expose `original_price` vs `calculated_price` and `is_on_sale` on product variants so `ProductCard` and `ProductDetailView` show strike-through sale pricing.
  3. Read enabled `store_shipping_options` from PocketBase in `listShippingOptions()` (filtering by `service_zone_countries` when shipping address country is known), falling back to default options if the table is empty.
  4. Deduct `inventory_quantity` / create `store_reservations` on checkout and restock on `receiveAdminReturn(..., { restock: true })`.

### Next Change 2: Real Payment Provider Integration (Stripe & Adyen)
- **Gap**: `api/store/payment-providers` advertises `pp_stripe_stripe` and `pp_adyen_adyen`, and `api/payment-return` exists, but `CheckoutView` (`pb_public/js/app.js`) and `medusa.js` only process `pp_system_default`.
- **What to do**:
  1. Server-side (`medusa.js` / `api/store/checkout`): When `STRIPE_SECRET_KEY` is set, use PocketBase's `$http.send()` to create/update a Stripe PaymentIntent (`https://api.stripe.com/v1/payment_intents`) and return `client_secret` on `payment_session`. Similarly, support Adyen `/sessions` when `ADYEN_API_KEY` + `ADYEN_MERCHANT_ACCOUNT` are set.
  2. Client-side (`pb_public/js/app.js`): Dynamically load Stripe.js / Adyen Web SDK only when `STRIPE_PUBLISHABLE_KEY` or `ADYEN_CLIENT_KEY` is present in `appConfig` and the user selects that provider in `CheckoutView`.
  3. Verify `api/payment-return/index.ejs` confirms the PaymentIntent / Adyen session before calling `completeCart`.

### Next Change 3: Product Media Upload (PocketBase File Storage)
- **Gap**: `store_products.gallery` (file field) was added in `1796000009`, but `/admin/products/:id` only accepts a `thumbnail` URL string.
- **What to do**:
  1. Add an upload endpoint (`api/admin/uploads/index.ejs` or `multipart/form-data` support in `api/admin/products/index.ejs`) that attaches files to `store_products.gallery` and returns `/api/files/store_products/<recordId>/<filename>`.
  2. Add drag-and-drop / file picker UI in `/admin/products/:id` to upload, reorder, and set `thumbnail` from `gallery`.

### Next Change 4: Admin Users, Audit Logs & Order Address Editing UI
- **Gap**: Admin auth only uses PocketBase `_superusers` or a single `ADMIN_EMAIL` env var; `update_addresses` exists in `admin.js` (`updateAdminOrder`), but `/admin/orders/:id` doesn't have an inline "Edit Addresses / Email" modal yet.
- **What to do**:
  1. Add inline "Edit Email / Shipping Address" modal on `/admin/orders/:id`.
  2. Add `/admin/settings/users` (list/create/delete `_superusers` or invited staff), `/admin/settings/workflows` (view recent order/return events), and `/admin/settings/profile` (change theme/password).

### Next Change 5: Storefront Auth Polish, Emails & Optional Country-Prefixed Routing
- **Gap**: Email verification generates a token in `store_customers`, but doesn't send an email; there is no Forgot/Reset Password flow; storefront uses cookie-based regions rather than `/:countryCode/` URLs.
- **What to do**:
  1. Wire `$app.newMailClient()` in `medusa.js` (guarded when SMTP is configured) for verification emails, password reset tokens, and order confirmations.
  2. Add `/account/forgot-password` and `/account/reset-password` views in `pb_public/js/app.js`.
  3. (Optional) Add `/:countryCode/` middleware/routing if strict Next.js `commerce-starter` URL parity is required, plus a 50-product demo seed script (`seed-demo-products.ts` parity).

---

## 3. Design Considerations & Notes

1. **Vue Template Precompilation (`scripts/build-js.mjs`)**
   - `build-js.mjs` extracts templates using `/template:\s*`([\s\S]*?)`,/g` and compiles them with `@vue/compiler-dom`.
   - **Rule**: Never put nested backticks (`` ` ``) inside any `template:` string in `pb_public/js/admin.js`, `components.js`, or `app.js`, or the regex will truncate the template and break the build.
2. **PocketBase JSVM (`goja`) Compatibility**
   - All code in `pb_hooks/` runs inside PocketBase's embedded Goja JS runtime (not Node.js) in production, while `tests/*.test.js` run in Node.js.
   - **Rule**: Guard any Node-specific APIs (`Buffer`, `crypto`, `process.env`) with `typeof` checks and prefer PocketBase globals (`$app`, `$security`, `$http`) when available.
3. **Backwards Compatibility & Demo Fallback**
   - `medusa.js` supports both PocketBase `$app` persistence and in-memory `getDemoState()` fallback (used by unit tests and stateless previews). Any new pricing/shipping/tax logic in `medusa.js` must gracefully fall back when `app` is `null` or when a new collection is empty.
4. **Verification Checklist**
   - After any edit: run `npm run build && npm run check && npm test`.
   - Periodically test a clean PocketBase boot (`rm -rf pb_data && npm run dev`) to verify all `pb_migrations/1796000001`–`1796000009` apply cleanly on an empty database.
