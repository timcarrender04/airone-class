# Reorder worksheet

Branch: `class/18-reorder-worksheet`. Weight: standard. You own this branch.

Give this file to the AI and tell it to implement the scope on this branch. Do not widen it.

Staff open `/reorder` and get a buyer worksheet for fragrances the dashboard already says are below their reorder point, plus a CSV. This page does not create a purchase order and does not receive oil.

## Done when

- The page loads `GET /admin/dashboard` through `useApi`.
- It renders `belowReorderPoint`: `label`, `availableMl`, `reorderPointMl`, `daysOfCover`, and `suggestedOrderMl`.
- Amounts use `ml` from `admin/lib/format.ts` on screen. The CSV keeps the raw numbers from the API.
- "Download CSV" columns: `label,availableMl,reorderPointMl,daysOfCover,suggestedOrderMl`.
- When `belowReorderPoint` is empty, `Empty` says every fragrance is above its reorder point.
- There is no button that posts an adjustment, a receive, or a purchase order.
- The admin nav has one new item, Reorder, to `/reorder`.

## Files you may add

- `admin/app/(app)/reorder/page.tsx`

## Shared lines

Append only. `admin/components/shell.tsx`: one object at the end of `NAV`.

No backend files. Do not add a reorder endpoint. The dashboard already returns the rows.

## Do not touch

`backend/**`, including `backend/src/inventory/`, `admin/app/(app)/inventory/**`, `admin/app/(app)/page.tsx`, and `admin/lib/api.ts`. Do not change reorder maths.

## House rules

This is a staff screen, so millilitres are allowed here. They are the dashboard's numbers, displayed and exported, not recomputed. Do not write `oil_movements`. No `.env` edits. Do not show `internalRef`; the dashboard reorder rows do not include it, and you must not go fetch it.

## How to build

The type is `Dashboard` in `admin/lib/api.ts`. Import it. Use `PageHeader`, `Panel`, `Empty`, `ErrorNote`, `Loading`, and `ml`.

The CSV is a Blob in the browser. Escape commas and quotes in `label`.

## How to QA

`cd admin && npm run lint && npm run typecheck`.

Sign in on http://localhost:3101/reorder with the API running. The rows match the dashboard "Reorder now" panel. Download the CSV and confirm the suggested amount matches the screen. The inventory pages still load, and you did not post a stock change.

There is no new backend test. Say that in the pull request.

## Pull request

Open it into `main` from this branch. Title: Reorder worksheet. The body says what you checked. Leave this scope file in the branch.
