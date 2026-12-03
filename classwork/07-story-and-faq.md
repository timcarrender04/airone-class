# Story and FAQ

Branch: `class/07-story-and-faq`. Weight: lighter. You own this branch.

Give this file to the AI and tell it to implement the scope on this branch. Do not widen it.

`/story` tells the house story from `STORY`. `/faq` lists `QUESTIONS`. The story page links to the FAQ. The footer gets a single new link.

## Done when

- `/story` shows `STORY.eyebrow`, `STORY.quote`, and each chapter's number, title, and body. It may use `STORY.images`.
- `/story` links to `/faq`.
- `/faq` renders every entry of `QUESTIONS` as a question and its answer, in that order.
- The footer About column has one new link, Our story, to `/story`. Do not also add a FAQ link in the footer. Do not change the existing "Our story" href that points at `/#about`; add a new link instead of rewriting it.

## Files you may add

- `frontend/app/(store)/story/page.tsx`
- `frontend/app/(store)/faq/page.tsx`

## Shared lines

Append only. `frontend/app/(store)/_parts/footer.tsx`: one new link object. Leave every other link and the newsletter form as they are.

No backend files.

## Do not touch

`frontend/app/(store)/_parts/catalog.ts`. Import `STORY` and `QUESTIONS` from it. Do not edit the home page, the header, or the bag. Do not rewrite the answers.

## House rules

The copy comes from the catalog module. Do not add claims about shipping, subscriptions, or inventory that are not already in `QUESTIONS`. No `.env` edits.

## How to build

Include `Header` and `Footer` on both pages the way `frontend/app/(store)/page.tsx` does. Copy Lab classes from that page. These pages can be server components.

## How to QA

`cd frontend && npm run lint && npm run typecheck`.

Open `/story` and `/faq` on port 3100. Confirm three chapters and every FAQ question, including the shipping answer and the guest-order answer. Follow the story's link to `/faq`.

There is no new backend test. Say that in the pull request.

## Pull request

Open it into `main` from this branch. Title: Story and FAQ. The body says what you checked. Leave this scope file in the branch.
