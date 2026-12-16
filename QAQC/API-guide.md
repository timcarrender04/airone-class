# Aironé API guide

How the Aironé backend works and how to call it. Covers every endpoint the API serves today: the public catalogue, one-time checkout, subscriptions, the admin API, and the Stripe webhook.

The code lives in [`backend/`](backend/). When this guide and the code disagree, the code wins; please fix the guide.

## Contents

1. [What the API does](#what-the-api-does)
2. [Running it](#running-it)
3. [Conventions](#conventions)
4. [Authentication](#authentication)
5. [How inventory works](#how-inventory-works)
6. [Public endpoints](#public-endpoints)
7. [One-time checkout](#one-time-checkout)
8. [Subscriptions](#subscriptions)
9. [Admin endpoints](#admin-endpoints)
10. [Stripe webhook](#stripe-webhook)
11. [Stripe setup](#stripe-setup)
12. [Configuration](#configuration)
13. [Testing](#testing)
14. [Known gaps](#known-gaps)

---

## What the API does

The API is the single backend for the storefront (`frontend/`) and the owner's operations app (`admin/`). Neither app talks to the database or to Stripe's secret API directly; they call this API.

It is responsible for four things:

- **Catalogue.** Two collections (Boutique with five fragrances, Essentials with six), eleven fragrances, each sold as 8 oz and 16 oz, with live stock counts.
- **Oil inventory in millilitres.** Each fragrance has one pool of oil. Every sale, hold and adjustment is written to an append-only ledger.
- **Payments through Stripe.** One-time purchases and subscriptions use Stripe's hosted Checkout page. Card data never reaches this API.
- **Admin data.** Orders, inventory, subscriptions and a dashboard for owners and staff.

**Stack:** Node 20, Fastify 5, TypeScript, PostgreSQL 16 through Drizzle ORM, Better Auth for logins, Stripe for payments.

```mermaid
flowchart LR
    SF["Storefront<br/>frontend/ :3100"] -->|"fetch, cookies"| API
    AD["Admin<br/>admin/ :3101"] -->|"fetch, cookies"| API
    API["Aironé API<br/>backend/ :4000"] --> DB[("PostgreSQL")]
    API -->|"create Checkout sessions,<br/>skip, cancel"| ST["Stripe"]
    ST -->|"signed webhooks"| API
    SF -.->|"customer redirected to pay"| ST
```

### Source map

| Path | What it holds |
| --- | --- |
| `src/server.ts` | Process entry: loads config, starts the server, runs the stale-checkout sweep |
| `src/app.ts` | Builds the Fastify app and registers every route group |
| `src/env.ts` | Validates environment variables |
| `src/db/schema.ts` | Database tables; migrations are in `drizzle/` |
| `src/auth/` | Better Auth setup, the `/api/auth/*` mount, `requireUser`, `requireStaff` and `requireOwner` guards |
| `src/catalog/routes.ts` | `GET /catalog`, `GET /fragrances/:slug` |
| `src/checkout/` | One-time checkout, the Stripe gateway, the webhook handler |
| `src/subscriptions/` | Subscription pricing, lifecycle logic and customer routes |
| `src/inventory/` | All oil maths, including the reorder plan (`maths.ts`), and every write to pools and the ledger (`service.ts`) |
| `src/orders/service.ts` | Fulfilment steps, staff notes and refunds; the order timeline |
| `src/admin/` | Everything under `/admin/*`: `routes.ts` (guard, `/me`, dashboard) plus `orders.ts`, `subscriptions.ts`, `inventory.ts`, `customers.ts` |
| `src/stripe/sync-catalog.ts` | Script that mirrors the catalogue into Stripe products and prices |

---

## Running it

Everything reads **one `.env` at the repository root** (template: [`.env.example`](.env.example)). There is no `backend/.env`.

```bash
# from the repository root, once: local Postgres for tests (and offline work)
docker compose up -d

cd backend
npm install
npm run db:migrate     # apply migrations to DATABASE_URL
npm run db:seed        # catalogue, 5,000 mL per pool, owner login (safe to re-run)
npm run stripe:sync    # create Stripe products and prices (safe to re-run)
npm run dev            # API on http://localhost:4000, reloads on save
```

For payments to complete locally, forward Stripe's webhooks to the API in a second terminal:

```bash
stripe listen --api-key "$STRIPE_SECRET_KEY" --forward-to localhost:4000/webhooks/stripe
```

`stripe listen` prints a signing secret (`whsec_…`). It must match `STRIPE_WEBHOOK_SECRET` in the root `.env`; restart the API after changing it.

Check it is up:

```bash
curl http://localhost:4000/health
# {"ok":true}
```

**Databases.** In development `DATABASE_URL` points at the Coolify dev Postgres (`airone-pg-dev`), reached over Tailscale. Tests never use it; they always run against the local Docker database `airone_test`.

**Production.** The Dockerfile in `backend/` builds the API, applies pending migrations on start, then serves on `PORT` (or `API_PORT`, default 4000). It has a `/health` check.

---

## Conventions

### Base URL and format

- Local base URL: `http://localhost:4000`. In code, use `NEXT_PUBLIC_API_URL`.
- Requests and responses are JSON. Send `Content-Type: application/json` on every `POST`.
- Timestamps are ISO 8601 strings in UTC, e.g. `"2026-12-29T16:45:55.000Z"`.
- Ids are UUIDs, except user ids, which are Better Auth's random strings.

### Units

| Quantity | Unit | Example |
| --- | --- | --- |
| Money | Integer **cents**, USD | `7900` = $79.00 |
| Oil | **Millilitres**, at most one decimal place | `241.3` |
| Cadence | Days between shipments | `30`, `45` or `60` |

Never do arithmetic on money as dollars or on oil as floats in the client. Display only.

### Errors

Every error the API raises on purpose has this shape:

```json
{ "error": "Human-readable message", "code": "machine_readable_code" }
```

- `code` is present when the client may want to branch on it (for example `insufficient_stock`, `subscription_full`).
- Validation failures (`400`) add `issues`, a list of Zod issues saying which field failed and why.
- Anything unexpected returns Fastify's default `500` body. Treat any `5xx` as "try again later".

| Status | Meaning |
| --- | --- |
| `400` | Request body or query is invalid |
| `401` | Not signed in |
| `403` | Signed in, but not allowed (a customer calling `/admin/*`) |
| `404` | Not found, or not yours (other users' records always return 404, never 403) |
| `409` | Conflicts with current state: out of stock, fully subscribed, already skipped |
| `502` | Stripe failed. Nothing was charged and any held oil was returned |
| `503` | Payments are not configured on this server (no `STRIPE_SECRET_KEY`) |

### CORS

Browsers may call the API only from `STOREFRONT_URL` and `ADMIN_URL`. Credentials (cookies) are allowed, so every `fetch` from those apps must pass `credentials: "include"`.

---

## Authentication

Logins are handled by [Better Auth](https://www.better-auth.com/), mounted at `/api/auth/*`. Accounts are email and password; passwords must be at least 8 characters.

### Sessions

Signing in sets an HTTP-only cookie, `better-auth.session_token`, valid for 7 days. Over HTTPS its name gains a `__Secure-` prefix, so never hard-code it. The browser sends the cookie automatically when `fetch` uses `credentials: "include"`.

```ts
const api = process.env.NEXT_PUBLIC_API_URL;

await fetch(`${api}/api/auth/sign-in/email`, {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
```

| Endpoint | Body | Does |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | `{ email, password, name }` | Creates a customer account and signs it in |
| `POST /api/auth/sign-in/email` | `{ email, password }` | Starts a session |
| `POST /api/auth/sign-out` | none | Ends the session |
| `GET /api/auth/get-session` | none | Returns `{ session, user }`, or `null` when signed out |

The `user` object includes `id`, `email`, `name` and `role`.

### Roles

| Role | Can use | How it is assigned |
| --- | --- | --- |
| `customer` | Public routes, `/account/*` | Every sign-up |
| `staff` | Everything, including `/admin/*` | Directly in the database for now |
| `owner` | Everything, including `/admin/*` | `npm run db:seed` creates one from `OWNER_EMAIL` and `OWNER_PASSWORD` |

A sign-up request cannot choose its own role: a `role` field in the body never results in staff access.

**Guards in code:** `requireUser` (any signed-in user) protects `/account/*`; `requireStaff` (staff or owner) protects `/admin/*`. Both are in `src/auth/auth.ts`.

**Guest checkout:** one-time purchases need no account. Subscriptions do, because the customer must come back to skip or cancel.

---

## How inventory works

Read this before building any screen that shows stock. The rules are what keep the shop from overselling.

### Oil pools

Each fragrance has **one pool of oil**, for example Boutique No. 01 with 5,000 mL. Both sizes draw from the same pool.

- **On hand:** oil physically in stock.
- **Reserved:** oil promised but not yet shipped (unpaid checkouts and subscriber holds).
- **Available** = on hand − reserved. Only available oil can be sold.

### Bottles from millilitres

Each bottle uses its nominal volume plus a fill-loss allowance (`fill_loss_pct`, currently 2%):

| Size | Nominal | Oil per bottle at 2% |
| --- | --- | --- |
| 8 oz | 236.6 mL | 241.3 mL |
| 16 oz | 473.2 mL | 482.7 mL |

```text
sellable bottles = floor(available mL ÷ mL per bottle)
```

So a full 5,000 mL pool can sell 20 × 8 oz **or** 10 × 16 oz, in any mix. All maths is done in whole tenths of a millilitre (`src/inventory/maths.ts`), so results are exact.

### Holds

| Hold | Taken when | Released when |
| --- | --- | --- |
| One-time checkout | `POST /checkout` succeeds | Payment completes (becomes a sale), the session expires, or after 60 minutes unpaid |
| New subscription | `POST /account/subscriptions/checkout` succeeds; holds **two** shipments | The first payment ships one; the other stays as the next shipment |
| Active subscription | Always; holds its **next** shipment | Each paid renewal ships it and takes a new hold; cancelling releases it |

Because subscriber oil is reserved, one-time buyers can never buy it.

### The ledger

Every change to a pool is a row in `oil_movements`, which is never edited or deleted:

| Reason | Effect |
| --- | --- |
| `receive` | Oil arrived (positive on hand) |
| `adjustment` | Manual correction, e.g. a spill (positive or negative on hand) |
| `reservation` | Oil held (reserved goes up) |
| `release` | Hold returned (reserved goes down) |
| `sale` | Oil left with an order (on hand and usually reserved go down) |
| `return` | Unopened bottles from a refunded order, put back on hand (staff choose this when refunding) |
| `bottling` | Reserved for the future bottling-run feature |

A pool's on-hand and reserved totals always equal the sum of its ledger rows. The tests check this.

---

## Public endpoints

No sign-in needed.

### `GET /health`

Returns `{ "ok": true }`. For load balancers and uptime checks.

### `GET /catalog`

Every active fragrance, grouped by collection, in display order.

```json
{
  "collections": [
    {
      "slug": "boutique",
      "name": "Boutique",
      "description": null,
      "fragrances": [ { "…": "same shape as GET /fragrances/:slug" } ]
    },
    { "slug": "essentials", "name": "Essentials", "description": null, "fragrances": [] }
  ]
}
```

### `GET /fragrances/:slug`

One fragrance. Slugs look like `boutique-no-01` or `essentials-no-04`. Unknown or retired slugs return `404`.

```json
{
  "id": "8cd0b840-5b2b-4a4a-8116-85455b343dba",
  "slug": "boutique-no-01",
  "collection": { "slug": "boutique", "name": "Boutique" },
  "number": 1,
  "label": "Boutique No. 01",
  "name": null,
  "mood": null,
  "notes": { "top": [], "middle": [], "base": [] },
  "scentColor": null,
  "variants": [
    {
      "id": "2f9e88e6-b43f-46bb-940a-b7afb8db16ee",
      "size": "8 oz",
      "priceCents": 7900,
      "sellable": 20,
      "inStock": true,
      "subscription": { "priceCents": 6320, "cadences": [30, 45, 60], "available": true }
    },
    {
      "id": "2e49b2ed-808a-4c74-9adc-7d6b460d1fd1",
      "size": "16 oz",
      "priceCents": 12000,
      "sellable": 10,
      "inStock": true,
      "subscription": { "priceCents": 9600, "cadences": [30, 45, 60], "available": true }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `label` | The display number, e.g. "Boutique No. 01". Always present |
| `name`, `mood`, `notes`, `scentColor` | Marketing details. Currently empty until the real fragrance details are entered |
| `variants[].id` | Pass this as `variantId` to checkout |
| `sellable` | Bottles of this size that can be bought right now |
| `inStock` | `sellable > 0`. Use it to disable the buy button |
| `subscription.priceCents` | Subscribe-and-save price (20% off) |
| `subscription.available` | Whether a new subscription for one bottle would be accepted. When `false` but `inStock` is `true`, offer one-time purchase only |

Supplier references and raw oil volumes are never in public responses.

---

## One-time checkout

Guest or signed-in. The customer pays on Stripe's hosted page; the order is only marked paid when Stripe's webhook confirms it.

```mermaid
sequenceDiagram
    participant B as Browser
    participant API
    participant S as Stripe
    B->>API: POST /checkout {items}
    API->>API: lock pools, check stock, hold oil, create pending order
    API->>S: create Checkout session
    API-->>B: {orderId, url}
    B->>S: redirect to url, customer pays
    S-->>B: redirect to /order/success?order=…
    S->>API: webhook checkout.session.completed
    API->>API: order paid, held oil becomes a sale
```

### `POST /checkout`

```json
{
  "items": [
    { "variantId": "2f9e88e6-b43f-46bb-940a-b7afb8db16ee", "quantity": 1 }
  ],
  "email": "optional@example.com"
}
```

- `items`: 1 to 20 lines; `quantity` 1 to 24. Repeated variants are merged.
- `email` is optional; Stripe collects it either way.

**`200`:**

```json
{ "orderId": "157db5ae-8dc3-4bdc-b2f8-3963286a81ff", "url": "https://checkout.stripe.com/…" }
```

Send the browser to `url`. Afterwards Stripe returns the customer to:

- **Paid:** `{STOREFRONT_URL}/order/success?order={orderId}`
- **Backed out:** `{STOREFRONT_URL}/fragrances`

| Error | When |
| --- | --- |
| `400` | Body invalid |
| `404` | A variant does not exist or is not for sale |
| `409` `insufficient_stock` | Not enough available oil for the whole order. Nothing is held |
| `502` | Stripe failed. The hold is released and nothing is charged |
| `503` | No Stripe key configured |

**What happens to the order:**

| Status | Meaning |
| --- | --- |
| `pending` | Checkout started; oil held for about 31 minutes |
| `paid` | Webhook confirmed payment; oil deducted |
| `cancelled` | Session expired or payment failed; oil returned |
| `refunded` | Refunded in full, from the admin or in the Stripe dashboard. A partly refunded order stays `paid` with `refundedCents` set |

A background sweep runs every 5 minutes and cancels any order still `pending` after 60 minutes, in case Stripe's "expired" webhook never arrived.

If payment arrives for an order whose hold was already released, the sale is still recorded and the oil deducted, because the customer did pay.

---

## Subscriptions

Subscribe and save 20%, delivered every 30, 45 or 60 days. Requires a signed-in customer.

### Rules

- **Never oversubscribed.** A new subscription is accepted only if the pool can cover **two** shipments: the first bottle and the next one. Otherwise `409 subscription_full`, before any payment.
- **The next shipment is always held** for every active subscriber, so one-time buyers can't take it.
- **Renewals always proceed.** If stock has dropped below what is promised (a spill, a late supplier), existing subscribers still renew and keep their hold. The pool's available oil goes negative and the admin dashboard flags it under `overCommittedPools` as the signal to reorder.
- **Skip** moves the next shipment out by one cadence, with no charge. It resumes on its own.
- **Cancel** stops future shipments and returns the held oil at once.
- **Only a paid Stripe invoice ships anything.** Each one creates a paid order and deducts the oil.

### Lifecycle

```mermaid
stateDiagram-v2
    [*] --> incomplete: POST /account/subscriptions/checkout
    incomplete --> active: first invoice paid
    incomplete --> cancelled: checkout expired or cancelled
    active --> active: renewal paid, or skip
    active --> past_due: renewal payment failed
    past_due --> active: Stripe retry succeeds
    active --> cancelled: Stripe ends it after cancel
    past_due --> cancelled: Stripe gives up
```

### `GET /account/subscriptions`

The signed-in customer's subscriptions, newest first. Abandoned checkouts are left out.

```json
{
  "subscriptions": [
    {
      "id": "7c70afaf-1f79-4aaa-bfb8-841512ae4a77",
      "description": "Boutique No. 03 · 8 oz",
      "quantity": 1,
      "cadenceDays": 30,
      "status": "active",
      "unitPriceCents": 6320,
      "nextShipmentAt": "2027-02-27T16:45:55.000Z",
      "nextShipmentSkipped": true,
      "skippedShipmentAt": "2027-01-28T16:45:55.000Z",
      "cancelAtPeriodEnd": false,
      "shippingName": "Clock Buyer",
      "shippingAddress": { "line1": "123 Test St", "city": "Galena", "state": "OH", "postal_code": "43021", "country": "US" },
      "canSkip": false,
      "createdAt": "2026-11-29T16:45:20.000Z"
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `status` | `incomplete`, `active`, `past_due` or `cancelled` |
| `nextShipmentAt` | When the next charge and shipment happen |
| `nextShipmentSkipped`, `skippedShipmentAt` | The customer skipped; this is the date that was skipped |
| `cancelAtPeriodEnd` | Cancelled by the customer; no more shipments |
| `canSkip` | Whether to show the Skip button |

### `POST /account/subscriptions/checkout`

```json
{ "variantId": "2f9e88e6-b43f-46bb-940a-b7afb8db16ee", "cadenceDays": 30, "quantity": 1 }
```

- `cadenceDays`: `30`, `45` or `60`.
- `quantity`: 1 to 6 bottles per shipment, default 1.

**`200`:** `{ "subscriptionId": "…", "url": "https://checkout.stripe.com/…" }`. Send the browser to `url`. Stripe returns the customer to:

- **Paid:** `{STOREFRONT_URL}/account/subscriptions?started={subscriptionId}`
- **Backed out:** `{STOREFRONT_URL}/fragrances/{slug}`

The subscription shows `incomplete` until Stripe confirms the first payment, usually within seconds.

| Error | When |
| --- | --- |
| `400` | Bad cadence, quantity or body |
| `401` | Not signed in |
| `404` `not_available` | Variant missing or not for sale |
| `409` `subscription_full` | Not enough oil for two shipments. Offer one-time purchase if `inStock` |
| `502` `checkout_failed` | Stripe failed; the hold is released |
| `503` | No Stripe key configured |

### `POST /account/subscriptions/:id/skip`

Skips the next shipment. No body. Returns the updated subscription in the same shape as the list.

- The next shipment moves out by exactly one cadence. For a 30-day subscription due 28 January, the next one becomes 27 February.
- Only one skip per upcoming shipment. Once that shipment goes out, the customer can skip again.
- The held oil stays held, because it is still the next shipment.

| Error | When |
| --- | --- |
| `404` `not_found` | No such subscription, or it belongs to someone else |
| `409` `not_active` | Not `active` (incomplete, past due or cancelled) |
| `409` `cancelling` | Already cancelled |
| `409` `already_skipped` | The next shipment is already skipped |

In Stripe a skipped subscription shows as "trialing" until it resumes. That is expected; see [Stripe setup](#stripe-setup).

### `POST /account/subscriptions/:id/cancel`

Cancels. No body. Returns the updated subscription.

- **Before the first payment:** `status` becomes `cancelled` straight away.
- **After that:** `cancelAtPeriodEnd` becomes `true` and no further charges happen. `status` stays `active` until Stripe ends the subscription at the end of the current period, then becomes `cancelled`.
- The held oil is returned to the pool immediately in both cases.
- Calling it again is harmless.

---

## Admin endpoints

All `/admin/*` routes need a signed-in `staff` or `owner`. Without a session they return `401`; for a customer, `403`. Routes marked **owner** also return `403` to staff.

Admin responses may include `internalRef` and raw oil volumes; public routes never do.

| Method and path | Purpose |
| --- | --- |
| `GET /admin/me` | Who is signed in |
| `GET /admin/dashboard` | The owner's summary screen |
| `GET /admin/orders` | Search and list orders; the packing queue |
| `GET /admin/orders/:id` | One order: items, timeline, refunds, oil movements |
| `POST /admin/orders/:id/fulfillment` | Pack, ship (with UPS tracking), deliver, or step back |
| `POST /admin/orders/:id/refund` | **owner** · Refund through Stripe, optionally returning bottles to stock |
| `POST /admin/orders/:id/notes` | Add a staff note to the timeline |
| `GET /admin/subscriptions` | All subscriptions with customer details |
| `GET /admin/subscriptions/:id` | One subscription with its shipments and oil movements |
| `POST /admin/subscriptions/:id/skip` · `/cancel` · `/pause` · `/resume` | Act on the customer's behalf |
| `PATCH /admin/subscriptions/:id/address` | Change where future shipments go |
| `GET /admin/inventory` | Every oil pool: stock, sellable bottles, reorder plan |
| `GET /admin/inventory/:poolId/movements` | A pool's ledger, newest first |
| `POST /admin/inventory/:poolId/adjust` | Receive oil or correct a count |
| `PATCH /admin/inventory/:poolId/settings` | **owner** · Lead time and safety days |
| `GET /admin/customers` | Everyone who has bought or has an account |
| `GET /admin/customers/:email` | One customer: orders, subscriptions, spend |

Service errors come back as `{ "error": "…", "code": "…" }`, so the admin app can match on `code` and show `error` to the user.

### `GET /admin/me`

```json
{ "id": "KdtLdDEsP1PkUSZaF8KsuZsZsUkKg0Pe", "email": "owner@airone.local", "role": "owner" }
```

### `GET /admin/orders`

| Query | Values | Default |
| --- | --- | --- |
| `q` | An order number (`1042` or `#1042`), or part of an email or name | none |
| `status` | `pending`, `paid`, `cancelled`, `refunded` | all |
| `fulfillment` | `open` (paid and not yet shipped: the packing queue), `unfulfilled`, `packed`, `shipped`, `delivered` | all |
| `from`, `to` | ISO dates; filters `createdAt` (`to` is exclusive) | none |
| `limit` | 1–200 | 50 |
| `offset` | 0 and up | 0 |

Returns `{ "orders": [ … ], "total": 87, "limit": 50, "offset": 0 }`. Newest first, except `fulfillment=open`, which is oldest paid first so the queue is worked in order. Each order:

| Field | Meaning |
| --- | --- |
| `orderNumber` | Sequential, human-friendly number |
| `status` | Payment state: see [One-time checkout](#one-time-checkout) |
| `fulfillmentStatus` | `unfulfilled`, `packed`, `shipped`, `delivered` |
| `deliveryMethod` | `ups` or `local_delivery` (Bell County hand delivery) |
| `carrier`, `trackingNumber`, `trackingUrl` | `UPS` and its tracking link once shipped; `null` for local delivery |
| `packedAt`, `shippedAt`, `deliveredAt` | When each step happened |
| `refundedCents`, `refundedAt` | Total refunded so far. Equal to `totalCents` means fully refunded |
| `email`, `customerName`, `shippingAddress` | From Stripe Checkout |
| `subtotalCents` | Sum of the lines at our prices |
| `totalCents` | What the customer actually paid (null until paid) |
| `subscriptionId`, `userId`, `stripeInvoiceId` | Set when the order came from a subscription renewal |
| `stripeSessionId`, `stripePaymentIntentId` | For finding the payment in Stripe |
| `createdAt`, `paidAt`, `cancelledAt` | Timestamps |
| `items[]` | `id`, `description`, `quantity`, `unitPriceCents`, `mlConsumed`, `restockedQuantity`, `variantId`, `poolId` |

Subscription renewals are orders too, so they go through the same packing queue.

### `GET /admin/orders/:id`

The same order shape plus:

| Field | Meaning |
| --- | --- |
| `refundableCents` | What can still be refunded (0 unless `paid`) |
| `customerKey` | The lower-cased email, for `GET /admin/customers/:email` |
| `account` | `{ id, email, name }` when the order was placed while signed in |
| `subscription` | `{ id, description, status, cadenceDays }` for a renewal |
| `events[]` | The timeline, oldest first: `type` (`note`, `fulfillment`, `refund`, `payment`), `message`, `data`, `actorEmail`, `createdAt` |
| `refunds[]` | One row per Stripe refund: `stripeRefundId`, `amountCents`, `note` |
| `movements[]` | The ledger rows this order caused. A paid one-time order shows a `reservation` then a `sale` |

### `POST /admin/orders/:id/fulfillment`

```json
{ "status": "shipped", "trackingNumber": "1Z999AA10123456784" }
```

| Field | Rule |
| --- | --- |
| `status` | `unfulfilled`, `packed`, `shipped` or `delivered` |
| `method` | `ups` (default) or `local_delivery`. Kept from earlier steps if left out |
| `trackingNumber` | Needed to reach `shipped` or `delivered` by UPS. Spaces are removed and letters upper-cased |
| `note` | Required when stepping back |

- Only `paid` orders can be fulfilled (`409 not_paid`; a refunded order is not `paid`).
- Forward moves may skip steps: packing and shipping in one call is fine.
- Going back is one step at a time, with a `note` (`409 bad_step`, `400 note_required`). Undoing a step clears its timestamp.
- Every change adds a `fulfillment` event to the timeline with who made it.
- UPS tracking is created by hand on ups.com for now; the UPS API is planned (see [Known gaps](#known-gaps)).

Returns the updated order. Errors: `tracking_required`, `bad_tracking`, `no_change`.

### `POST /admin/orders/:id/refund` (owner)

```json
{ "amountCents": 7900, "note": "One bottle arrived broken", "restock": [{ "orderItemId": "…", "quantity": 1 }] }
```

| Field | Rule |
| --- | --- |
| `amountCents` | Positive, at most `refundableCents` (`400 too_much`) |
| `note` | Required, at least 3 characters |
| `restock` | Bottles coming back unopened. Each is returned to its pool as a `return` ledger row. Leave empty when nothing comes back |

What happens, in order:

1. The amount and the restock lines are checked. A line can never be restocked past the quantity sold (`400 too_many`). Nothing has been charged or refunded if this fails.
2. Stripe is asked for the refund, with an idempotency key, so a double-click refunds once. One-time orders refund their payment intent; subscription shipments refund their invoice's payment. If Stripe refuses: `502 refund_failed`.
3. In one transaction: the refund is recorded, `refundedCents` goes up, the order becomes `refunded` once the whole amount is back, and any restocked oil is put on hand.

Returns `{ "order": { … }, "refundId": "re_…" }`. Stripe then sends `refund.created`, which is recognised as already recorded.

### `POST /admin/orders/:id/notes`

`{ "message": "Customer asked for gift wrap" }` → `201`. The note joins the timeline.

### `GET /admin/inventory`

```json
{
  "fillLossPct": 2,
  "salesWindowDays": 30,
  "pools": [
    {
      "poolId": "1d171e9e-71c5-49d6-bbeb-c5d54159a6db",
      "fragranceId": "8cd0b840-5b2b-4a4a-8116-85455b343dba",
      "label": "Boutique No. 01",
      "name": null,
      "internalRef": "Mesa Verde · Fermin",
      "status": "active",
      "onHandMl": 5000,
      "reservedMl": 0,
      "availableMl": 5000,
      "reservedForSubscriptionsMl": 0,
      "overCommitted": false,
      "sizes": [
        { "variantId": "2f9e88e6-…", "size": "8 oz", "mlPerUnit": 241.3, "sellable": 20 },
        { "variantId": "2e49b2ed-…", "size": "16 oz", "mlPerUnit": 482.7, "sellable": 10 }
      ],
      "leadTimeDays": 30,
      "safetyDays": 14,
      "soldLast30DaysMl": 3000,
      "reorder": {
        "dailyMlSold": 100,
        "reorderPointMl": 4400,
        "daysOfCover": 50,
        "belowReorderPoint": false,
        "suggestedOrderMl": 2400
      },
      "updatedAt": "2026-11-29T16:55:01.756Z"
    }
  ]
}
```

- `reservedForSubscriptionsMl` is the part of `reservedMl` held for subscribers; the rest is unpaid one-time checkouts.
- `overCommitted` is `true` when more oil is promised than is on hand. Reorder.
- `internalRef` (the supplier's name for the oil, then the supplier, e.g. "Cabana · Maxair") appears only in admin responses: on each pool here, and on each item of `GET /admin/orders/:id`.

**Reorder plan** (`src/inventory/maths.ts`, `reorderPlan`), from oil sold in the last 30 days:

```text
daily mL sold     = mL sold in 30 days ÷ 30
reorder point     = daily × (lead time + safety days) + mL held for subscriptions
suggested order   = daily × (lead time + safety days + 30) + held − available, rounded up to 100 mL
days of cover     = available ÷ daily (null with no recent sales)
```

`belowReorderPoint` is `true` when available oil is at or under the reorder point: time to order. Lead time defaults to 30 days and safety to 14, per pool.

### `PATCH /admin/inventory/:poolId/settings` (owner)

`{ "leadTimeDays": 45, "safetyDays": 7 }` (either or both; lead time 1–365, safety 0–180). Returns `{ "pool": { … } }`. Stock totals are never changed here.

### `GET /admin/inventory/:poolId/movements`

```json
{
  "pool": { "id": "…", "fragranceId": "…", "onHandMl": 5000, "reservedMl": 0, "leadTimeDays": 30, "safetyDays": 14, "updatedAt": "…" },
  "movements": [
    {
      "id": "49e3e621-f3d1-41f5-849d-7270a4092c6b",
      "reason": "receive",
      "deltaMl": 5000,
      "reservedDeltaMl": 0,
      "orderId": null,
      "subscriptionId": null,
      "note": "Opening balance (seed data)",
      "actorEmail": "owner@airone.local",
      "createdAt": "2026-11-29T16:55:01.579Z"
    }
  ]
}
```

Up to the 500 most recent movements. `actorEmail` is set for manual changes and restocks; automatic ones (sales, holds) have `null`.

### `POST /admin/inventory/:poolId/adjust`

```json
{ "deltaMl": -120.5, "reason": "adjustment", "note": "Spill while decanting" }
```

| Field | Rule |
| --- | --- |
| `deltaMl` | Non-zero, at most one decimal place. Positive adds oil, negative removes it |
| `reason` | `receive` (must be positive) or `adjustment` |
| `note` | Required, at least 3 characters. Kept in the ledger with who made the change |

Returns `{ "pool": { … } }` with the new totals. The storefront's `sellable` counts change immediately.

### `GET /admin/subscriptions`

| Query | Values |
| --- | --- |
| `status` | `incomplete`, `active`, `past_due`, `cancelled`, or `paused` (active with billing paused) |
| `q` | Part of the customer's email or name, or the product description |

Returns up to 500, newest first, with every stored field plus `customerEmail` and `customerName`. Unlike the customer view this includes `heldMl`, `mlPerShipment`, `pausedAt` and the Stripe ids.

### `GET /admin/subscriptions/:id`

The same fields plus `shipments[]` (its orders, newest first, with `trackingUrl`) and `movements[]` (its holds and sales in the ledger, newest 100).

### Staff subscription actions

`POST /admin/subscriptions/:id/skip`, `/cancel`, `/pause`, `/resume`. No body. Each returns the updated subscription. They follow the same rules as the customer's own actions, on any customer's subscription:

| Action | Effect | Refused when |
| --- | --- | --- |
| `skip` | Next shipment skipped; resumes one cadence later | Not active, paused, ending, or already skipped |
| `cancel` | Ends at period end; held oil returns to the pool now. The ledger note says "Cancelled by staff" | — (already cancelled is a no-op) |
| `pause` | Stripe stops charging (`pause_collection`, invoices voided). **The next shipment stays held**, so resuming cannot be refused for lack of oil | Not active, ending, or already paused |
| `resume` | Charging restarts; `nextShipmentAt` comes from Stripe's current period end | Not paused |

Paused subscribers count in `activeSubscribers` but not in MRR or upcoming renewals.

### `PATCH /admin/subscriptions/:id/address`

```json
{ "name": "Carol C", "address": { "line1": "2 Oak St", "line2": null, "city": "Temple", "state": "TX", "postal_code": "76501", "country": "US" } }
```

US only; `state` is the two-letter code, `postal_code` 5 digits (or ZIP+4). Future shipments use it; orders already created keep theirs.

### `GET /admin/customers`

Optional `q` (part of an email or name). A customer is an **email address**: accounts and guest buyers are merged on it. Orders placed while signed in count towards the account's email even if Stripe captured a different one.

```json
{
  "customers": [
    {
      "key": "carol@example.com",
      "email": "carol@example.com",
      "name": "Carol C",
      "hasAccount": true,
      "orderCount": 2,
      "spentCents": 14220,
      "lastOrderAt": "…",
      "activeSubscriptions": 1,
      "createdAt": "…"
    }
  ],
  "total": 1
}
```

`spentCents` is paid orders net of refunds. Most recent buyers first; accounts that never bought come last.

### `GET /admin/customers/:email`

URL-encode the email. Returns `{ key, account, name, summary, orders, subscriptions }`, where `summary` is `{ orderCount, spentCents, refundedCents, firstOrderAt, lastOrderAt }`. `404` when the email has neither an account nor an order.

### `GET /admin/dashboard`

```json
{
  "monthStart": "2026-11-01T00:00:00.000Z",
  "revenueCents": 26860,
  "orderCount": 4,
  "shipping": { "toShip": 3, "oldestPaidAt": "2026-11-28T15:02:11.000Z" },
  "belowReorderPoint": [
    { "poolId": "…", "label": "Boutique No. 03", "availableMl": 1200, "dailyMlSold": 60, "reorderPointMl": 2640, "daysOfCover": 20, "belowReorderPoint": true, "suggestedOrderMl": 3300 }
  ],
  "lowestPools": [
    { "poolId": "…", "label": "Boutique No. 05", "availableMl": 158.7, "sizes": [ "…" ] }
  ],
  "subscriptions": {
    "activeSubscribers": 1,
    "pausedSubscribers": 0,
    "mrrCents": 6320,
    "renewalsNext30Days": [
      { "subscriptionId": "…", "description": "Boutique No. 03 · 8 oz", "quantity": 1, "nextShipmentAt": "…", "mlPerShipment": 241.3 }
    ],
    "overCommittedPools": [ { "poolId": "…", "label": "Boutique No. 05", "availableMl": -82.6 } ]
  }
}
```

| Field | Meaning |
| --- | --- |
| `revenueCents`, `orderCount` | Orders paid since the start of the month (UTC), one-time and subscription, net of refunds |
| `shipping.toShip` | Paid orders not yet shipped; `oldestPaidAt` is how long the oldest has waited |
| `belowReorderPoint` | Active pools at or under their reorder point, with the suggested order |
| `lowestPools` | The five active pools with the least available oil |
| `activeSubscribers` | Subscriptions in `active`, including paused ones and ones cancelling at period end |
| `mrrCents` | Monthly recurring revenue. Every cadence is scaled to 30 days; paused and cancelling subscriptions are excluded |
| `renewalsNext30Days` | Shipments due in the next 30 days, soonest first (not paused) |
| `overCommittedPools` | Pools with negative available oil. Reorder these first |

---

## Stripe webhook

### `POST /webhooks/stripe`

Called by Stripe, never by the apps. Every request must carry a valid `Stripe-Signature` header made with `STRIPE_WEBHOOK_SECRET`; anything else gets `400`. If the secret is not configured the route answers `503`.

**Replays are safe.** Each Stripe event id is recorded in the same database transaction as its effect, so a redelivered event does nothing. Subscription orders are also unique per Stripe invoice.

The response is `{ "received": true, "result": "…" }`. `result` says what happened, which is useful in logs and in the Stripe dashboard.

| Event | Effect | Typical `result` |
| --- | --- | --- |
| `checkout.session.completed` (one-time, paid) | Order paid, oil deducted, buyer details saved | `paid` |
| `checkout.session.async_payment_succeeded` | Same, for delayed payment methods | `paid` |
| `checkout.session.expired`, `checkout.session.async_payment_failed` (one-time) | Order cancelled, hold released | `released` |
| `checkout.session.completed` (subscription) | Shipping address saved on the subscription | `shipping_saved` |
| `checkout.session.expired` (subscription) | Unpaid subscription cancelled, two-shipment hold released | `ended` |
| `invoice.paid` (first or renewal, amount above $0) | Paid order created, oil deducted, next shipment held | `shipped` |
| `invoice.payment_failed` | Subscription marked `past_due`; hold kept while Stripe retries | `past_due` |
| `customer.subscription.deleted` | Subscription `cancelled`, any hold released | `ended` |
| `refund.created`, `refund.updated` | Refund recorded on the order (matched by `metadata.order_id`, else by payment intent). Oil is **not** returned: only staff know whether bottles came back | `refund_recorded`, or `refund_already_recorded` for the echo of an admin refund |
| Anything else | Nothing | `ignored` |

Other results: `duplicate` (event already handled), `already_paid`, `already_recorded`, `unknown_order`, `unknown_subscription`. Failed or cancelled refunds are `ignored`.

**Notes for anyone changing this code:**

- `invoice.paid` can arrive **before** `checkout.session.completed`. The subscription is found through `metadata.subscription_id`, which Checkout copies onto the Stripe subscription and every invoice it raises.
- Only invoices with `billing_reason` of `subscription_create` or `subscription_cycle` and an amount above zero ship anything. Skips create $0 invoices on purpose; those are ignored.
- Stripe gives the shipping address only on the Checkout session, never on renewal invoices. It is stored on the subscription and copied to every shipment's order.

---

## Stripe setup

- **Account:** the Airone sandbox (test mode). Keys are in the root `.env`.
- **Prices:** checkout sends one-time prices inline. Subscriptions use Stripe prices found by **lookup key**:

  | Lookup key | Price |
  | --- | --- |
  | `boutique-no-01_8oz_once` | One-time $79.00 |
  | `boutique-no-01_8oz_sub30` | $63.20 every 30 days |
  | `boutique-no-01_16oz_sub45` | $96.00 every 45 days |

  Pattern: `{fragrance slug}_{size}_{once | sub30 | sub45 | sub60}`.
- **Keeping Stripe in step:** after adding a fragrance or changing a price, run `npm run stripe:sync` in `backend/`. It creates what is missing and replaces changed prices (Stripe prices can't be edited), moving the lookup key across. Running it twice changes nothing.
- **Skips and trials:** skipping uses Stripe's trial mechanism to move the next charge. If Stripe's trial-ending emails are switched on in the dashboard, a customer who skips might get one. Leave those emails off.
- **Production webhooks:** create a webhook endpoint in the Stripe dashboard pointing at `https://<api-domain>/webhooks/stripe`, subscribed to the events in the table above, and set its signing secret as `STRIPE_WEBHOOK_SECRET` on the server.

---

## Configuration

All variables live in the root `.env` locally, and in Coolify for deployed environments. The backend validates them on start (`src/env.ts`) and refuses to boot if one is invalid.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string |
| `BETTER_AUTH_SECRET` | Yes | Signs session cookies. At least 32 characters |
| `API_URL` | Yes in production | The API's own public URL |
| `STOREFRONT_URL`, `ADMIN_URL` | Yes in production | Allowed browser origins, and where Stripe sends customers back |
| `STRIPE_SECRET_KEY` | For payments | Without it, checkout routes answer `503` |
| `STRIPE_WEBHOOK_SECRET` | For payments | Verifies webhook signatures |
| `API_PORT` / `PORT` | No | Listening port; `PORT` wins if both are set. Default 4000 |
| `NODE_ENV` | No | `development`, `test` or `production` |
| `OWNER_EMAIL`, `OWNER_PASSWORD` | For seeding | Owner account created by `npm run db:seed` |

The storefront and admin apps read the same file. Only variables starting with `NEXT_PUBLIC_` reach the browser: `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.

---

## Testing

```bash
docker compose up -d   # from the repository root
cd backend
npm test               # 53 tests
npm run typecheck
```

- Tests run against the local `airone_test` database only, and refuse to start against any database whose name doesn't end in `_test`.
- Each test file wipes and reseeds that database.
- Stripe is replaced by a fake gateway, and webhooks are sent with real signatures made from a test secret, so the full webhook path is exercised without network calls.
- Coverage includes the oil maths, holds and releases, concurrent checkouts and sign-ups racing for the last stock, webhook replays, skip and cancel, access control, and a check that every pool's totals equal its ledger.

For a live end-to-end check, use a Stripe **test clock** to move time forward and watch renewals and skips happen; the subscription flow was verified this way.

---

## Known gaps

Not built yet. Clients should not assume these exist.

- **No order lookup for customers.** The checkout success page receives `?order={id}`, but there is no public endpoint to fetch an order's status, and no "my orders" endpoint.
- **Refunds.** A refund made in the Stripe dashboard is recorded, but never returns oil; restock by hand with an adjustment. A dashboard refund of a subscription shipment is not matched (only one-time orders store a payment intent); refund those from the admin. A refund that later fails in Stripe is not reversed.
- **Shipping labels.** UPS labels are bought on ups.com and the tracking number typed in. Planned: the UPS API to create labels and update delivery status automatically.
- **Order edits.** An order's address and items can't be changed after payment.
- **Account management.** No password reset, email verification or role-management endpoints. Staff are promoted in the database.
- **Catalogue editing.** Fragrances, names, notes and prices can only be changed in the database (then `npm run stripe:sync`).
- **Subscription changes.** Customers can skip and cancel; staff can also pause, resume and change the address. No scent swap, cadence change or date change yet.
- **Shipping and tax.** Checkout charges the bottle price only. US addresses only.
- **Emails.** No order confirmations, shipping notices (the hook is marked in `src/orders/service.ts`), renewal notices or failed-payment messages.
- **Rate limiting.** None on any route, including sign-in.
