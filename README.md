# Pocket Medusa

Self-contained e-commerce storefront and Medusa Admin Portal running from a single PocketBase + PocketPages project.

## Running Locally

```bash
npm install
npm run dev
```

- **Storefront**: `http://localhost:8090/`
- **Medusa Admin Portal**: `http://localhost:8090/admin` (also accessible at `/app`)
- **PocketBase Superuser UI**: `http://localhost:8090/_/`

Sign in to `/admin` using your PocketBase superuser account (or set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`).

## Scripts

- `npm run dev` — Build JS bundles and run Tailwind CSS watcher + PocketBase dev server
- `npm run build` — Build minified CSS and pre-compiled Vue JS bundles (`app.bundle.min.js`, `admin.bundle.min.js`)
- `npm run check` — Syntax-check all backend hooks, utils, and frontend scripts
- `npm test` — Run unit, admin, and live PocketBase E2E tests (`node --test tests/*.test.js`)
- `npm run seed:demo` — Seed 50 deterministic demo products into a running instance (`scripts/seed-demo-products.mjs`)
