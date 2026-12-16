# Aironé

Custom e-commerce platform for a fragrance company. Scope and intent: `Airone-Proposal.md`
(note: the proposal still recommends Shopify; the build is fully custom with Stripe).

## Layout

- `brand/` — tokens, theme CSS and logos pulled from the live site. Source of truth for design.
- `frontend/` — storefront, Next.js 16 + HeroUI v3 + Tailwind 4, "Lab" apothecary design. Everything lives in
  the `app/(store)/` route group: `/`, `/fragrances` (search via `?q=`), `/fragrances/airone-no-1`
  (Boutique No. 1–5 at `airone-no-N`, Essential No. 1–6 at `airone-essential-no-N`; content from `QAQC/Airone master guide.pdf`), `/sign-in`, `/sign-up`; components in `app/(store)/_parts/`. Data is still the static
  `_parts/catalog.ts`; the bag is in memory (`_parts/shop.tsx`); checkout and auth are not connected.
  The site is `noindex` until launch (`app/layout.tsx`).
- `admin/` — owner/staff operations app, Next.js 16 + HeroUI v3: dashboard, orders & fulfilment, subscriptions,
  inventory & reorder, customers. Talks to the API from the browser (cookie session); no server-side data fetching.
- `backend/` — API: Fastify + Drizzle + Postgres, Better Auth, Stripe Checkout.
- `docker-compose.yml` — local Postgres on port **5440** (databases `airone` and `airone_test`).

Each app is self-contained with its own lockfile and Dockerfile; production runs on Coolify.

## Admin commands (run in `admin/`)

```
npm run dev                 # http://localhost:3101, calls NEXT_PUBLIC_API_URL
npm run lint && npm run typecheck
```

Sign in with a staff or owner account (the seeded owner from `.env`). Staff are promoted in the database
(`user.role`). `scripts/shoot-admin.cjs` screenshots every screen to `design/admin/` (needs `playwright-core`
on `NODE_PATH`; not a project dependency).

## Backend commands (run in `backend/`)

```
docker compose up -d        # from repo root: start Postgres
npm run db:migrate
npm run db:seed             # 11 fragrances (5 Boutique, 6 Essentials), 5,000 mL per pool, owner login from .env
npm run dev                 # API on http://localhost:4000
npm test                    # needs Postgres running; uses airone_test only
npm run typecheck
npm run db:generate         # after editing src/db/schema.ts
npm run stripe:sync         # mirror variants into Stripe products/prices (re-runnable)
```

Stripe: the root `.env` holds the sandbox test keys. For local webhooks run
`stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:4000/webhooks/stripe`
and put the secret it prints in `STRIPE_WEBHOOK_SECRET`. Stripe prices are found by
lookup key, e.g. `boutique-no-01_8oz_once`, `boutique-no-01_8oz_sub30`.

Environment: **one `.env` at the repository root** serves backend, frontend and admin (template:
`.env.example`). Backend scripts load it with `--env-file=../.env`; `frontend/next.config.ts` loads it
with `loadEnvConfig("..")`, and so does `admin/next.config.ts`. There is no per-app `.env`.
The API port is `API_PORT` (a bare `PORT` would also be picked up by Next). In the browser only
`NEXT_PUBLIC_*` values are visible. Storefront dev port 3100, admin 3101, API 4000.

Databases: `DATABASE_URL` in the root `.env` points at the Coolify **dev** Postgres (`airone-pg-dev`, port 5441 on the
Coolify server; project "Airone", environments `dev` and `production`). Ids and URLs are in the root
`.env`. Tests always use the local Docker `airone_test` database, so `docker compose up -d` is still
needed for `npm test`. Production Postgres is private to the Coolify server.

Production: storefront `aironecollection.com` (`www` redirects), admin `admin.aironecollection.com`, API
`api.aironecollection.com` (Coolify apps `airone-storefront`, `airone-admin`, `airone-api`). Cloudflare proxies
all of them with A records to the Coolify server's public IP (SSL mode Full); Coolify's Traefik holds the
Let's Encrypt certificates, so Coolify domains are `https://`. Variables are set per app in Coolify (list
at the end of `.env.example`). The storefront's `API_URL` and the admin's `NEXT_PUBLIC_API_URL` are **build**
variables. In production the API refuses to start unless `API_URL`, `STOREFRONT_URL` and `ADMIN_URL` are https
and not localhost. The image has no `tsx`: seed and Stripe sync run in the API container as
`npm run db:seed:prod` (no opening balances in production) and `npm run stripe:sync:prod`.

## Rules that are easy to break

- Oil is tracked in **mL per fragrance**, not bottles. All volume maths goes through
  `backend/src/inventory/maths.ts` (integer tenths of a mL). Do not do float maths on volumes elsewhere.
- Pool totals change only through `backend/src/inventory/service.ts`, which writes the
  `oil_movements` ledger and the cached totals together. The ledger is append-only.
- In a transaction, call `lockPools` **before** inserting rows that reference a pool, or
  concurrent checkouts deadlock.
- Subscriptions: a new subscriber needs **two** shipments of oil available (first + next), and
  every active subscription keeps its next shipment held (`subscriptions.held_ml`). Only a paid
  invoice ships and deducts (`recordShipment` in `backend/src/subscriptions/service.ts`).
  Lock order is always subscription row, then pool.
- Skip-next uses Stripe `trial_end`, so Stripe shows the subscription as "trialing" until it resumes
  and raises a $0 invoice, which the webhook ignores on purpose.
- Stripe only gives the shipping address on the checkout session, never on renewal invoices;
  it is stored on the subscription.
- Public routes must never return `internalRef` or raw oil volumes.
- `internalRef` is the supplier's name for the oil ("Cabana · Maxair"). A pool counts one physical oil, so
  the seed refuses to give a number a different oil, or retire it, while its pool has stock, orders or
  subscriptions (`relabelConflicts` in `backend/src/db/seed-data.ts`). Outside production it is allowed,
  because dev stock is placeholder.
- Fulfilment and refunds go through `backend/src/orders/service.ts`, which writes the `order_events`
  timeline. Refunds are idempotent on the Stripe refund id (`order_refunds`); returned bottles go back to
  stock only through `returnOilForOrder` (a `return` ledger row), never from the webhook.
- Admin routes: staff by default; refunds and inventory settings are owner-only (`requireOwner`).
- Money is integer cents.
