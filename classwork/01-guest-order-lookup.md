# Guest order lookup

Branch: `class/01-guest-order-lookup`. Weight: standard. You own this branch.

Give this file to the AI and tell it to implement the scope on this branch. Do not widen it.

A guest who paid without an account can open `/orders`, enter the order number and the email used at checkout, and see that order. A wrong email looks the same as an unknown number.

## Done when

- `GET /orders/lookup?number=&email=` returns 200 only when both match one order.
- The number may be `1042` or `#1042`. Compare the email with `lower(trim(...))`.
- The JSON includes `orderNumber`, `status`, `fulfillmentStatus`, `deliveryMethod`, `carrier`, `trackingNumber`, `items` (`description`, `quantity`, `unitPriceCents` only), `subtotalCents`, `totalCents`, and `refundedCents`.
- A missing or mismatched email, or an unknown number, is 404 with `{ "error": "Order not found" }`. Missing query params are 400.
- The response never includes millilitres, pool ids, Stripe ids, `userId`, or `internalRef`.
- `/orders` has the form, the result, a not-found message, and a loading state.
- The footer Client care column has one new link, Order lookup, to `/orders`.

## Files you may add

- `backend/src/orders/lookup.ts` — the route plugin. Read `orders` and `order_items` with Drizzle. Do not import `backend/src/orders/service.ts`.
- `backend/test/order-lookup.test.ts`
- `frontend/app/(store)/orders/page.tsx` and a fetch helper in that folder.

## Shared lines

Append only. Do not reorder.

- `backend/src/app.ts`: import the plugin and `await app.register(...)` after the existing registers.
- `frontend/app/(store)/_parts/footer.tsx`: one link object in the Client care `links` array. Leave every other link and the newsletter form as they are.

## Do not touch

`backend/src/inventory/`, `backend/src/checkout/`, `backend/src/orders/service.ts`, `backend/src/subscriptions/`, `backend/src/db/schema.ts`, existing tests, and existing storefront pages (`page.tsx`, `catalog.ts`, `shop.tsx`, `bag.tsx`, `header.tsx`, fragrance pages).

## House rules

Money stays integer cents. Display dollars only in the page. Public JSON never includes `internalRef` or raw oil volumes. No `.env` edits, no new secrets, no email sending.

## How to build

Register the route yourself. It is public: do not add `requireUser`.

In the test, use `setup()` from `backend/test/helpers.ts`. Insert one paid order and one `order_items` row with `ctx.db`. Take `variantId` and `poolId` from the seeded `boutique-no-01` fragrance (`with: { variants: true, pool: true }`). Call the route with `ctx.app.inject`. Do not drive this through checkout.

The storefront layout does not render a header. Include `Header` and `Footer` the way `frontend/app/(store)/page.tsx` does. Call the API with `process.env.NEXT_PUBLIC_API_URL` (default `http://localhost:4000`). Keep the fetch helper inside the new folder. Style it by copying classes from `frontend/app/(store)/page.tsx` and `frontend/app/(store)/_parts/footer.tsx` (`lab-title`, `lab-type`, `lab-btn`, `lab-gutter`).

## How to QA

From the repo root, `docker compose up -d`. Then `cd backend && npm test && npm run typecheck`. Then `cd frontend && npm run lint && npm run typecheck`.

With the API on port 4000 and the storefront on port 3100, open `/orders`. Look up the seeded shape: a real number plus the right email shows the item name and the total; a wrong email shows the same not-found message as a bad number. Confirm the JSON has no `ml` field.

## Pull request

Open it into `main` from this branch. Title: Guest order lookup. The body says what you checked. Leave this scope file in the branch.
