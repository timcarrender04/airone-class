# Class features

Twenty features. One student owns one branch. The branch starts with a scope file and no feature code. Check that branch out, give the scope file to an AI coding agent, then test the result and open a pull request into `main`.

The scope file stays in the pull request. Review checks the work against it.

## Claim a branch

```bash
git fetch origin
git checkout class/01-guest-order-lookup
```

Read `classwork/01-guest-order-lookup.md` (the number matches the branch). If the branch already has commits after the scope commit, someone else has started it. Pick a different branch.

One owner per branch. Open the pull request from that branch into `main`.

## What you are building on

Aironé is a fragrance store. The storefront is `frontend/` (http://localhost:3100). The staff app is `admin/` (http://localhost:3101). The API is `backend/` (http://localhost:4000). Postgres for tests is `docker compose up -d` from the repository root.

Oil is millilitres in the ledger. Money is integer cents. Public responses never include `internalRef` or raw oil volumes. Those rules are in every scope.

## The twenty branches

Lighter work is a new storefront page on data that already exists. Standard work adds a page and sometimes a small read API. Heavier work adds a new table and an admin list.

| Branch | Weight | What the student ships |
| --- | --- | --- |
| `class/01-guest-order-lookup` | Standard | Guest looks up one order with its number and email |
| `class/02-account-orders` | Standard | Signed-in customer sees their own orders |
| `class/03-refill-self-service` | Standard | Signed-in customer lists, skips, or cancels a refill |
| `class/04-find-your-scent` | Standard | Three-question quiz with a scent and a system |
| `class/05-diffuser-pages` | Lighter | A page per diffuser system |
| `class/06-sample-set` | Lighter | Discovery-set page, no new product to buy |
| `class/07-story-and-faq` | Lighter | Story page and FAQ |
| `class/08-live-catalog` | Standard | Catalog page fed by `GET /catalog` |
| `class/09-scent-compare` | Standard | Two scents, notes side by side |
| `class/10-scent-search` | Standard | Search box over the live catalog |
| `class/11-business-inquiries` | Heavier | For-business form stored for staff |
| `class/12-newsletter-list` | Heavier | Email list signup stored for staff |
| `class/13-restock-waitlist` | Heavier | Restock request stored for staff |
| `class/14-saved-scent-profile` | Heavier | Signed-in customer saves a scent profile |
| `class/15-packing-sheet` | Standard | Printable packing queue |
| `class/16-renewal-calendar` | Standard | Refills due in the next 30 days, by week |
| `class/17-customer-value` | Standard | Customers ranked by spend, plus a CSV |
| `class/18-reorder-worksheet` | Standard | Buyer worksheet for oil below the reorder point, plus a CSV |
| `class/19-house-activity` | Standard | Staff feed of the order timeline |
| `class/20-shipping-estimator` | Standard | $10, free over $150, or free in Bell County. Checkout is unchanged |

## Shared files

Most of the work is new files. A few branches also append one line to a shared file. Keep both sides when those pull requests conflict. Do not reorder existing lines.

`backend/src/app.ts` — one register call: 01, 02, 11, 12, 13, 14, 19, 20.

`backend/src/db/schema.ts`, a new migration, and `backend/drizzle/meta/_journal.json` — 11, 12, 13, 14. Keep every journal entry. Do not edit `0000` through `0003`.

`backend/test/helpers.ts` — add the new table to the existing truncate list, and nowhere else: 11, 12, 13, 14.

`admin/components/shell.tsx` — one nav item: 11, 12, 13, 15, 16, 17, 18, 19.

`frontend/app/(store)/_parts/footer.tsx` — one new link, and do not change the newsletter form: 01 through 14, and 20.

No branch edits the oil ledger, the Stripe webhook, checkout pricing, or the existing storefront and admin pages. Each scope names the files.
