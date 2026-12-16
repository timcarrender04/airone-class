# Refill self-service

Branch: `class/03-refill-self-service`. Weight: standard. You own this branch.

Give this file to the AI and tell it to implement the scope on this branch. Do not widen it.

A signed-in customer opens `/account/refills` and uses the subscription routes that already exist. They can see each refill, skip the next shipment when the API allows it, and cancel. Cancelling asks for confirmation first.

## Done when

- The page calls `GET /account/subscriptions`, `POST /account/subscriptions/:id/skip`, and `POST /account/subscriptions/:id/cancel` with the session cookie.
- Each row shows `description`, `quantity`, `cadenceDays`, `status`, `unitPriceCents`, `nextShipmentAt`, and whether the next shipment is skipped or the refill is paused.
- Skip is available only when the payload says `canSkip` is true.
- Cancel is behind a confirmation step. After either action, the row updates from the response.
- A 401 sends the customer to `/sign-in`. An empty list tells them they have no refill yet.
- The page never shows `heldMl`, millilitres, or Stripe ids. The customer API already omits those; do not add a new subscription route to fetch them.
- The footer Client care column has one new link, Your refills, to `/account/refills`.

## Files you may add

- `frontend/app/(store)/account/refills/page.tsx`
- A fetch helper beside that page.

Do not add `account/layout.tsx` or `account/page.tsx`. Those belong to other branches.

## Shared lines

Append only. `frontend/app/(store)/_parts/footer.tsx`: one link object in the Client care `links` array. Leave every other link and the newsletter form as they are.

No backend files. No new route.

## Do not touch

`backend/**`, `frontend/app/(store)/_parts/catalog.ts`, `shop.tsx`, `bag.tsx`, `header.tsx`, the home page, and the fragrance pages. Do not add swap, pause, cadence change, or a date picker. Those write the subscription service, which this branch does not change.

## House rules

Money stays integer cents. Display the price with `formatCents` from `frontend/app/(store)/_parts/catalog.ts`. No `.env` edits and no email sending.

## How to build

Read the response shape in `backend/src/subscriptions/routes.ts` (`present`). Copy the request style from `admin/lib/api.ts`: `credentials: "include"`, `NEXT_PUBLIC_API_URL` defaulting to `http://localhost:4000`. Keep that helper in the new folder. Do not import the admin app from the storefront.

Include `Header` and `Footer` the way `frontend/app/(store)/page.tsx` does. Copy Lab classes from that page.

The skip and cancel routes return 503 when Stripe is not configured. Show the API error string. Do not catch that by changing the backend.

## How to QA

`cd frontend && npm run lint && npm run typecheck`.

With the API on port 4000 and the storefront on port 3100, sign in and open `/account/refills`. Confirm the empty state when the account has no subscription. If you have a test subscription, confirm skip shows only when `canSkip` is true, and cancel does nothing until the confirmation step. Confirm the screen has no millilitre figure.

There is no new backend test. Say that in the pull request.

## Pull request

Open it into `main` from this branch. Title: Refill self-service. The body says what you checked. Leave this scope file in the branch.
