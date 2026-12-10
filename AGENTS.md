# AGENTS.md - Project Best Practices & Guidelines

Guidelines and coding standards for AI agents working in this PocketBase + PocketPages e-commerce codebase (`pocket-medusa`).

## Architecture & Code Structure

### 1. Server-Side Logic in `pb_hooks`
- **Keep Views Clean**: Delegate storefront, checkout, payment, and admin logic to helper functions in `pb_hooks/pages/utils/medusa.js`, `pb_hooks/pages/utils/admin.js`, `pb_hooks/pages/utils/pb_store.js`, and `pb_hooks/pages/utils/store.js`.
- **Goja JSVM Compatibility**: Code in `pb_hooks/` runs inside PocketBase's embedded Goja JS runtime in production and Node.js in `node --test`. Use `getEnv(key, fallback)` from `constants.js` (checking `$os.getenv` first, then `process.env`) and guard Node-only APIs (`Buffer`, `crypto`).
- **Database Transactions**: Wrap multi-step mutations (such as `completeCart` order creation, inventory deduction, and promotion usage increments) in `$app.runInTransaction(...)` when running in PocketBase, and never make external `$http.send()` calls inside a transaction.

### 2. Frontend & Styling
- **Tailwind & DaisyUI**: Use DaisyUI component classes (`btn`, `card`, `badge`, `modal`, `skeleton`) and Tailwind utility classes supporting both `nord` and `dark` themes.
- **Vue Template Precompilation**: `scripts/build-js.mjs` extracts `template:` strings via regex. Never put nested backticks inside any `template:` string in `pb_public/js/app.js`, `pb_public/js/admin.js`, or `pb_public/js/components.js`.

### 3. Code Quality & Verification
- Run `npm run build && npm run check && npm test` after edits to verify CSS/JS bundling, syntax, unit tests, and the live PocketBase E2E smoke test.
