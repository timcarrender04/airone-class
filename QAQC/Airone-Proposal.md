# Aironé — Website & Operations Platform Proposal

Nov 29, 2026 · Tim Carrender

## Summary

We build Aironé as two connected pieces: a quiet, editorial storefront where anyone can find a fragrance and buy in a few taps, and an operations platform that tracks oil by volume, forecasts demand against a 30-day supplier lead time, and shows you recurring revenue at a glance.

The guiding rule: every feature lives in the backend unless the customer truly needs to see it. That is what made The Dink House work, and it keeps the brand feeling premium.

We launch with the essentials in about 8 weeks, then add the deeper operations and growth tools in two later phases. Compensation is tied to online sales, so you keep capital for inventory.

## What I heard

Aironé is a fragrance company that also sells diffusers. The business runs on recurring refills and retention, not one-time hardware sales.

- **Brand:** sophisticated, warm, luxurious, minimal. Le Labo and Aesop for restraint and warmth; Thomas Blonde for product and lifestyle presentation; Hotel Collection's functionality without its clutter.
- **Catalog:** nine fragrances in two collections, Boutique (5) and Essentials (4), shown as numbered scents (Boutique No. 01, Essentials No. 01). Internal references never appear on the site.
- **Pricing (draft):** 8 oz $79, 16 oz $120, subscriptions 20% off, with room for promotions.
- **Supply:** a local perfumer plus an overseas supplier with about 30 days to restock. You buy oil in bulk and bottle it yourself.
- **The test:** someone who knows nothing about diffusers lands, understands the product, finds a scent, picks the right diffuser for their space, and checks out without friction.

The live site ([aironecollection.com](https://aironecollection.com)) is already the brand. Signature No. 1–4 are $79 for 8 oz and $120 for 16 oz. Four systems sit beside them: Essential $99, Studio $129, Home $299, Estate $349, each tied to a room, a tank, and one refill size. Checkout is guest Stripe. A three-question quiz, a bag with a free-shipping bar, Bell County hand delivery, pre-order, and order lookup by email are all there. There is no account and no subscription. The new site stays at that level of restraint and moves the catalog to the two collections above. What changes is the path through it.

## Brand on par, workflow better

The pages should feel like the same house: numbered scents, a quiet serif, one mood line, notes, and enough room around the product. We do not add chrome, banners, or a louder navigation to make it feel new. The improvement is the sequence — find a scent, leave with the right system and the right refill, come back without starting over.

**Keep, as the customer already knows it**

- The number plus a mood name (No. 1 — Modern Luxury), top / heart / base notes, and one inspiration line on the fragrance page.
- Each system explained by the room, the coverage, the tank, and the refill that belongs in it, including a clear note when a size is the wrong one. Today Essential and Studio take 8 oz; Home and Estate take 16 oz.
- The phone bar: Home, Shop, Quiz, Bag.
- Guest checkout. Paying does not require an account. Apple Pay and Google Pay stay on that screen.
- Order lookup with the order number and the email used at checkout.
- Shipping said once, in the bag, before payment: $10, free over $150, arriving in 3–7 days.
- Free hand delivery in Bell County, in 1–2 business days.
- Pre-order that charges today and still ships the rest of the bag now. Essential and Home are the current pre-orders.
- One email list, one or two notes a month, with restock news for the signature line.
- Our Story, including the commercial work, told the way it is told now.
- What the customer sees of fulfillment: packed, shipped, delivered, a local courier, and a tracking link.

**The same job, a shorter path**

- The quiz stays three questions: room, mood, and how much space. It then fills the bag with one scent, the matching system, and the refill size that system takes. A sample set is the other button, for someone who is not ready for hardware. Today the quiz stops at a recommendation, and the sampler page links to a product that is not for sale.
- On a system page, "this system with its refill" is one action. The $10 pairing that already exists is the price of that action, shown there. Today the saving shows up later, next to a second discount.
- Subscribe and save becomes the way a refill comes back. The customer chooses 30, 45, or 60 days, and can swap, skip, pause, or move the date from their account.
- The free-shipping bar stays in the bag. Bell County delivery is named on the system and checkout pages, so a local customer sees it before they type a ZIP.
- Pre-order keeps the current promise and adds a ship-by date on the product page and in the confirmation email.
- An account, after the purchase, holds orders, one-tap reorder, the subscription, and the scent the quiz chose. Lookup by email stays for anyone who never creates one.
- Mail that belongs to an order: confirmation, shipping, a refill reminder timed to the bottle they bought, back-in-stock, and a pre-order update. The list itself stays short.

**Leave behind**

- The email popup. One capture, in the footer.
- "Three items, 15% off." It makes a bigger cart, not a returning customer. A private code can still exist for a one-off offer. It is not a field on the page, and there is no BOGO and no standing sale banner.
- The journal, until a piece is actually written. The three posts on the live site share the same placeholder text.
- The sampler page as it stands. The offer comes back as a real sample set, reached from the quiz.
- Price-band filters. Scent family and room are how people already choose.
- A login step in checkout, and anything from the staff order desk appearing on the storefront.

## Customer experience

Five top-level pages, one path: answer the quiz or open a system, leave with the matching refill, then choose a one-time bottle or a subscription.

**Navigation:** On the phone, Home · Shop · Quiz · Bag. The full menu is Fragrances · Diffusers · Find Your Scent · For Business · Account. Checkout never asks for an account.

**Core pages**

| Page | What it does |
| --- | --- |
| Home | One editorial hero, the two collections, "how it works" in three steps, one subscription callout |
| Fragrance page | Number + mood name, a one-line mood, top/heart/base notes, one inspiration line, size picker, one-time vs subscribe |
| Diffusers | Room, coverage, tank, and the refill size it takes, with "add this system and its refill" as one action |
| Find Your Scent | Three questions — room, mood, scale — that return one scent, the matching system, and the right refill, plus a sample set |
| For Business | Commercial scenting for churches, hotels and offices: a short inquiry form that creates a lead in the backend |
| Account | Orders, one-tap reorder, subscription controls, the scent profile from the quiz. Optional. |

**Purchase options**

- One-time: 8 oz or 16 oz, both drawing from the same oil inventory. The page recommends the size the system actually holds.
- Subscribe & save 20%: every 30, 45, or 60 days. Swap, skip, pause, or change the date from the account page.
- The first order: a system and its refill added together, with the pairing price shown on the product page. The first refill can start the subscription. This is the main path for a new customer.
- Preorders: charged today, with a ship-by date on the product page and in the confirmation. Everything else in the bag ships on the normal schedule.
- Samples: a small set of the numbered scents, offered from the quiz, credited toward the first full-size bottle.

**Promotions:** the pairing price and subscribe-and-save are the offers on the site. Anything else is set in the backend and appears only while it is active. No permanent banners, no code box in the bag.

**Automated emails:** order and shipping, a refill reminder timed to the size and cadence bought, back-in-stock, preorder updates, and subscription renewal notices. The list stays at one or two notes a month.

**Mobile:** phone-first. Guest checkout with Apple Pay and Google Pay, so a repeat buyer can finish in under a minute. The bag shows the pairing, the subscription choice, and the distance to free shipping before payment.

## Operations platform

Inventory is tracked as millilitres of oil per fragrance, not as bottles. Every order, bundle and subscription deducts its volume from one shared pool, and the reorder alert accounts for the 30-day lead time.

**How volume inventory works**

- Each fragrance has one oil pool, for example Boutique No. 01 with 5,000 mL on hand.
- Each sellable size maps to a volume: 8 oz = 236.6 mL, 16 oz = 473.2 mL, plus a configurable fill-loss allowance (start at 2%).
- 5 L therefore covers about 21 eight-ounce bottles or 10 sixteen-ounce bottles, in any mix.
- Bottles, caps, labels, boxes and diffusers are tracked as separate unit counts. A bundle deducts each of its parts.
- Upcoming subscription renewals **reserve** oil ahead of time, so the site never oversells volume already promised to subscribers.
- A "bottling run" screen converts oil into finished bottles when you pre-fill, so both pre-bottled and fill-to-order work.

**Reorder logic.** Each fragrance gets a reorder point based on its recent sales velocity, its supplier's lead time and a safety buffer:

```
Reorder point (mL) = daily mL sold × (lead time days + safety days) + mL reserved for subscriptions
```

When available oil drops below that point, the dashboard flags it and suggests an order quantity that covers the next cycle. Lead time is set per supplier, so the local perfumer and the overseas supplier are planned differently.

**Operations modules**

| Module | What you get |
| --- | --- |
| Inventory | Oil by volume, components by unit, reservations, bottling runs, adjustments with a reason log |
| Suppliers & POs | Supplier records with lead times, purchase orders (draft → sent → in transit → received), receiving updates stock automatically |
| Costing | Oil cost per mL, components, shipping, duties and freight rolled into a landed cost per bottle |
| Margins | Profit by product, fragrance, collection and channel, after discounts |
| Customers | Purchase history, subscription status, lifetime value, churn and the reasons subscribers give |
| Commercial accounts | Business customers with custom pricing, recurring orders and invoices |
| Content | Add, retire or rename fragrances, change prices and run promotions with no redesign |

**Owner dashboard.** One screen: revenue this month, monthly recurring revenue and active subscribers, top fragrances, items below their reorder point, open POs with expected arrival dates, and upcoming renewals for the next 30 days.

## Recommended approach & stack

I recommend Shopify for the storefront, checkout and subscription billing, plus a custom Aironé Ops app for inventory, purchasing and reporting. You get a proven checkout and payment security out of the box, and the custom work goes where off-the-shelf tools fall short: volume-based oil inventory.

| Option | Pros | Cons |
| --- | --- | --- |
| **Shopify + custom Ops app (recommended)** | Trusted checkout, Shop Pay and Apple Pay, subscription and email apps, you can edit content yourself | Monthly platform and app fees |
| Fully custom (like The Dink House) | Total control, no app fees | Payments, subscription billing and security become ours to build and maintain, so launch is slower |
| Shopify alone with apps | Fastest launch | No app manages oil by volume, so inventory stays manual |

The key link: Shopify counts units, so the Ops app converts mL on hand into a sellable count for each size and pushes it to Shopify automatically. Shopify sends every order and subscription renewal back, and the Ops app deducts or reserves the oil.

```mermaid
flowchart LR
    subgraph Shopify["Shopify (customer side)"]
        SF["Storefront<br/>Pages, quiz, checkout"]
        SUB["Subscriptions<br/>Swap, skip, pause"]
    end
    subgraph Ops["Aironé Ops (custom app)"]
        OIL["Oil inventory (mL)<br/>One pool per fragrance"]
        PO["Suppliers and POs<br/>Lead times, receiving"]
        COST["Costing and margins<br/>Landed cost per bottle"]
        DASH["Owner dashboard<br/>MRR, reorders, renewals"]
    end
    EMAIL["Klaviyo email<br/>Cart, refill, back-in-stock"]
    SUP["Suppliers<br/>Local perfumer<br/>Overseas, 30 days"]

    SF -- "orders and renewals" --> OIL
    OIL -- "stock per size" --> SF
    OIL --> EMAIL
    PO <--> SUP
```

Checkout and billing stay in Shopify; the Ops app owns stock, purchasing and reporting, and tells the storefront what can be sold.

## Phased scope

Phase 1 gets a complete, sellable site live in about 8 weeks, including subscriptions and volume-based inventory. Purchasing, margins and commercial tools follow once real sales data exists.

| Phase | Weeks | Scope | Gate to next phase |
| --- | --- | --- | --- |
| **1 · Launch** | 1–8 | Brand system and logo options · Storefront, 9 fragrance pages · Three-question quiz, system-and-refill pairing, subscriptions, sample set · Preorders with a ship-by date · Oil inventory + Shopify sync · Order, shipping, and refill emails | **Go live:** test orders and stock sync pass |
| **2 · Operate** | 9–14 | Suppliers and purchase orders · Reorder alerts and quantities · Landed cost and margins · Owner dashboard · Back-in-stock alerts | **Start Phase 3:** 60 days of sales data |
| **3 · Grow** | 15–20 | Commercial accounts · Recurring B2B orders, invoices · Subscription analytics · Personalized recommendations · Second imagery round | — |

Timelines assume assets and fragrance details arrive in week 1. Phase 3 starts after about 60 days of sales, so reorder forecasts and recommendations work from real numbers rather than guesses.

## Brand, logo & imagery

A small, documented design system comes first, so the site, packaging and emails all look like one brand. The live site is the quality bar: same restraint, same weight of type, same amount of space around a product. The new system meets that. It does not decorate past it.

- **Palette:** warm neutrals (bone, sand, clay, soft charcoal) with one muted accent. No pure white or pure black.
- **Type:** a refined serif for headings and fragrance numbers, a quiet sans for body text. The number (No. 01) becomes the visual signature on the site and the labels.
- **Logo:** I'll present 2–3 wordmark directions alongside a refresh of the current mark. A typographic wordmark with a careful accent on the É is likely the most timeless option. You choose; nothing changes unless it's clearly better.
- **Imagery:** one consistent AI-assisted "shoot" built from your four product photos. Warm interiors, linen, stone, wood, soft daylight, very few props. The diffusers stay exactly as manufactured; only the environment is generated.
- **Per-fragrance mood:** each scent gets one hero image and one texture image matched to its notes (for example, cedar and smoke vs. citrus and linen).
- **Guardrail:** every product shown must match the real unit's shape, finish and size, so customers get what they see.

## Compensation framework

I'm proposing a revenue share on online sales with a cap, so you keep cash for inventory and the total stays tied to what the work is worth. The percentages below are starting points for us to discuss.

| Option | Upfront | Ongoing | Best if |
| --- | --- | --- | --- |
| A. Revenue share + cap | $0 | 8% of online net sales until I've received 1.5× the development value, then 2% for ongoing support | Cash is tight now and you expect steady growth |
| B. Hybrid | ~30% of development value at launch | 5% of online net sales until 1.25× is reached, then 2% | You want a lower long-term share |
| C. Buyout option | Added to A or B | You can pay off the remaining balance at any time and drop to the support rate | You want a clean exit once revenue grows |

**What 8% looks like:** $5,000/month in online sales = $400; $15,000 = $1,200; $40,000 = $3,200.

**Development value.** Phase 1 is roughly 180–240 hours of design and build; Phases 2–3 add about 160–220 more. We agree on an hourly value up front, and that number sets the cap.

**Terms to agree in writing**

- "Online net sales" = website and subscription revenue after discounts and refunds, before tax and shipping. Commercial deals I didn't build tools for are excluded.
- Monthly statement generated straight from the dashboard, so the numbers are transparent to both of us.
- Aironé pays platform, app, hosting and email costs directly.
- Aironé owns the site, content and customer data. I keep the right to reuse non-Aironé-specific code.
- Support scope at the 2% rate: fixes, small changes and uptime; new features are quoted separately.
- What happens if the business is sold or the site is rebuilt elsewhere.

I'm not a lawyer, so we should have this reviewed before we sign.

## What I need from you & next steps

**To start design (week 1)**

- [ ] Logo files and the four transparent product photos
- [ ] Final list of which diffusers we carry, with coverage (sq ft) and refill compatibility
- [ ] Notes for each fragrance (top/middle/base), even rough ones
- [ ] Access to the current site's admin, domain registrar and email list

**To build operations (weeks 2–4)**

- [ ] Current oil on hand per fragrance (mL) and component counts
- [ ] Supplier details: minimum order, cost per litre, lead time, shipping and duties

**Open questions**

- Keep the live pattern of a number plus a mood name (No. 1 — Modern Luxury) for the new collections?
- Keep the live refill rule — Essential and Studio on 8 oz, Home and Estate on 16 oz — as the systems carry over?
- What does the sample set cost, and is it credited in full toward the first bottle?
- Are 30, 45, and 60 days the cadences you want, or a shorter list?
- Is the overseas supplier's 30 days door to door, or before freight?
- Do commercial customers buy through the site or get invoiced?

**Next step:** a 60-minute call to agree Phase 1 scope and the compensation option. I'll follow with a homepage and fragrance-page design concept within a week of getting the assets.
