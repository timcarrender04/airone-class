"use client";

import { Drawer, NumberField } from "@heroui/react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { accountFetch, currentAccount } from "./api";
import { BULK_PERCENT_OFF, CADENCES, SUBSCRIBE_PERCENT_OFF, formatCents, type Cadence, type Size } from "./catalog";
import { fontVars } from "./fonts";
import { usePhotos } from "./bottle";
import { Vessel } from "./vessel";
import { useShop, type BagLine } from "./shop";

import { FRAGRANCES } from "./links";

const choiceTab =
  "lab-type border-b border-transparent pb-1 text-[12px] text-[var(--lab-grey)] aria-selected:border-[var(--lab-ink)] aria-selected:text-[var(--lab-ink)]";

function PurchaseChoice({
  name,
  cadence,
  onChange,
}: {
  name: string;
  cadence: Cadence | null;
  onChange: (cadence: Cadence | null) => void;
}) {
  return (
    <div className="mt-2">
      <div role="tablist" aria-label={`Purchase for ${name}`} className="flex gap-4">
        <button type="button" role="tab" aria-selected={cadence === null} className={choiceTab} onClick={() => onChange(null)}>
          one-time
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={cadence !== null}
          className={choiceTab}
          onClick={() => {
            if (cadence === null) onChange(CADENCES[0]);
          }}
        >
          subscribe
        </button>
      </div>
      {cadence !== null && (
        <div role="radiogroup" aria-label={`Refill every for ${name}`} className="mt-2 flex flex-wrap items-center gap-2">
          <span className="lab-type text-[12px] text-[var(--lab-grey)]">every</span>
          <div className="flex">
            {CADENCES.map((days) => (
              <button
                key={days}
                type="button"
                role="radio"
                aria-checked={cadence === days}
                onClick={() => onChange(days)}
                className="lab-type -ml-px h-7 w-9 border border-[var(--lab-rule-strong)] text-[12px] aria-checked:border-[var(--lab-ink)] aria-checked:bg-[var(--lab-ink)] aria-checked:text-white"
              >
                {days}
              </button>
            ))}
          </div>
          <span className="lab-type text-[12px] text-[var(--lab-grey)]">days · {SUBSCRIBE_PERCENT_OFF}% off</span>
        </div>
      )}
    </div>
  );
}

type Variant = { id: string; size: string; inStock: boolean; subscription: { available: boolean } };
type Catalog = {
  devices: { slug: string; inStock: boolean }[];
  collections: { fragrances: { slug: string; variants: Variant[] }[] }[];
};

const SHORT = "Not enough stock for one or more items";

/** Storefront slugs (`airone-no-1`) are not the API slugs (`boutique-no-01`). */
function variantFor(catalog: Catalog, scentKey: string, size: Size): Variant | null {
  const boutique = /^airone-no-(\d+)$/.exec(scentKey);
  const essential = /^airone-essential-no-(\d+)$/.exec(scentKey);
  const slug = boutique
    ? `boutique-no-${boutique[1].padStart(2, "0")}`
    : essential
      ? `essentials-no-${essential[1].padStart(2, "0")}`
      : null;
  if (!slug) return null;
  const label = size === "16oz" ? "16 oz" : "8 oz";
  for (const collection of catalog.collections) {
    const variant = collection.fragrances.find((fragrance) => fragrance.slug === slug)?.variants.find((item) => item.size === label);
    if (variant) return variant;
  }
  return null;
}

export function Bag() {
  const { lines, count, totals, setQty, setPurchase, remove, bagOpen, setBagOpen } = useShop();
  const photos = usePhotos();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkout() {
    setPending(true);
    setError(null);
    try {
      const once = lines.filter((line) => line.kind === "scent" && line.cadence === null);
      const subs = lines.filter((line) => line.kind === "scent" && line.cadence !== null);
      const machines = lines.filter((line) => line.kind === "system");
      if ((once.length > 0 || machines.length > 0) && subs.length > 0) {
        setError("Check out a subscription on its own.");
        setPending(false);
        return;
      }
      if (subs.length > 1) {
        setError("Start one subscription at a time.");
        setPending(false);
        return;
      }
      const catalog = await accountFetch<Catalog>("/api/catalog");
      const variantOf = (line: BagLine) => (line.scentId && line.size ? variantFor(catalog, line.scentId, line.size) : null);
      if (subs.length === 1) {
        const line = subs[0];
        const variant = variantOf(line);
        if (!variant || line.cadence === null) {
          setError("That fragrance can't be checked out.");
          setPending(false);
          return;
        }
        if (!variant.subscription.available) {
          setError(SHORT);
          setPending(false);
          return;
        }
        if (!(await currentAccount())) {
          setError("Sign in to start a subscription.");
          setPending(false);
          return;
        }
        const { url } = await accountFetch<{ url: string }>("/api/account/subscriptions/checkout", {
          method: "POST",
          body: { variantId: variant.id, cadenceDays: line.cadence, quantity: line.qty },
        });
        window.location.assign(url);
        return;
      }
      const items: { variantId: string; quantity: number }[] = [];
      for (const line of once) {
        const variant = variantOf(line);
        if (!variant) {
          setError("That fragrance can't be checked out.");
          setPending(false);
          return;
        }
        if (!variant.inStock) {
          setError(SHORT);
          setPending(false);
          return;
        }
        items.push({ variantId: variant.id, quantity: line.qty });
      }
      const deviceLines = machines.flatMap((line) => (line.systemId ? [{ slug: line.systemId, quantity: line.qty }] : []));
      if (deviceLines.some((line) => !catalog.devices.some((device) => device.slug === line.slug && device.inStock))) {
        setError(SHORT);
        setPending(false);
        return;
      }
      if (deviceLines.length !== machines.length) {
        setError("That diffuser can't be checked out.");
        setPending(false);
        return;
      }
      if (items.length === 0 && deviceLines.length === 0) {
        setError("Nothing in the bag can be checked out.");
        setPending(false);
        return;
      }
      const { url } = await accountFetch<{ url: string }>("/api/checkout", {
        method: "POST",
        body: { items, devices: deviceLines },
      });
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setPending(false);
    }
  }

  return (
    <Drawer.Backdrop isOpen={bagOpen} onOpenChange={setBagOpen}>
      <Drawer.Content placement="right">
        <Drawer.Dialog className={`${fontVars} lab-overlay flex w-[92vw] max-w-md flex-col rounded-none bg-white p-0`}>
          <Drawer.CloseTrigger />
          <Drawer.Header className="border-b border-[var(--lab-rule)] px-6 py-5">
            <Drawer.Heading className="lab-title text-[18px]">Your bag ({count})</Drawer.Heading>
          </Drawer.Header>

          <Drawer.Body className="min-h-0 flex-1 overflow-y-auto p-0">
            {lines.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-5 px-8 text-center">
                <Vessel tone="#b9b7b0" height={130} />
                <p className="lab-type text-[13px] text-[var(--lab-grey)]">your bag is empty…</p>
                <Link href={FRAGRANCES} className="lab-btn" onClick={() => setBagOpen(false)}>
                  See the fragrances
                </Link>
              </div>
            ) : (
              <ul>
                {lines.map((line) => (
                  <li key={line.id} className="grid grid-cols-[72px_1fr] gap-4 border-b border-[var(--lab-rule)] px-6 py-5">
                    <div className="flex h-24 items-end justify-center bg-[#ebeae5]">
                      {line.image ? (
                        <span className="relative block h-24 w-[72px] overflow-hidden">
                          <Image src={line.image} alt="" fill sizes="72px" className="object-cover" />
                        </span>
                      ) : line.scentId && photos[line.scentId] ? (
                        <span className="relative block h-24 w-[72px]">
                          <Image src={photos[line.scentId]} alt="" fill sizes="72px" className="object-contain p-1 mix-blend-multiply" />
                        </span>
                      ) : (
                        <Vessel tone={line.tone ?? "#b9b7b0"} height={84} label={false} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="lab-title text-[15px]">{line.name}</p>
                        <p className="lab-type text-[13px]">{formatCents(line.unitCents * line.qty)}</p>
                      </div>
                      <p className="lab-type mt-1 text-[12px] text-[var(--lab-grey)]">{line.detail.toLowerCase()}</p>
                      {line.kind === "scent" && line.size && (
                        <PurchaseChoice
                          name={line.name}
                          cadence={line.cadence}
                          onChange={(cadence) => setPurchase(line.id, cadence)}
                        />
                      )}
                      {line.note && <p className="lab-type text-[12px] text-[var(--lab-grey)]">{line.note.toLowerCase()}</p>}
                      <div className="mt-3 flex items-center justify-between">
                        <NumberField
                          aria-label={`Quantity of ${line.name}`}
                          value={line.qty}
                          minValue={1}
                          maxValue={12}
                          onChange={(qty) => setQty(line.id, Number.isFinite(qty) ? qty : 1)}
                        >
                          <NumberField.Group className="h-8 rounded-none">
                            <NumberField.DecrementButton />
                            <NumberField.Input className="w-9 text-center" />
                            <NumberField.IncrementButton />
                          </NumberField.Group>
                        </NumberField>
                        <button type="button" className="lab-type text-[12px] underline underline-offset-2" onClick={() => remove(line.id)}>
                          remove
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Drawer.Body>

          {lines.length > 0 && (
            <Drawer.Footer className="flex-col items-stretch gap-3 border-t border-[var(--lab-rule)] px-6 py-5">
              <dl className="lab-type flex flex-col gap-1 text-[13px]">
                <div className="flex justify-between">
                  <dt>subtotal</dt>
                  <dd>{formatCents(totals.subtotalCents)}</dd>
                </div>
                {totals.bulkEligible && (
                  <div className="flex justify-between">
                    <dt>three or more · {BULK_PERCENT_OFF}%</dt>
                    <dd>−{formatCents(totals.bulkCents)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt>shipping</dt>
                  <dd>{totals.shippingCents === 0 ? "free" : formatCents(totals.shippingCents)}</dd>
                </div>
              </dl>
              <div className="flex items-baseline justify-between border-t border-[var(--lab-rule)] pt-3">
                <span className="lab-title text-[14px]">Total</span>
                <span className="lab-type text-[18px]">{formatCents(totals.totalCents)}</span>
              </div>
              {lines.some((line) => line.cadence === null) && (
                <p className="lab-type text-[11px] text-[var(--lab-grey)]">
                  {totals.bulkEligible
                    ? `${BULK_PERCENT_OFF}% comes off this order at checkout.`
                    : totals.itemsToBulk === 1
                      ? `One more item, and ${BULK_PERCENT_OFF}% comes off the order.`
                      : `${totals.itemsToBulk} more items, and ${BULK_PERCENT_OFF}% comes off the order.`}
                </p>
              )}
              <button type="button" className="lab-btn h-11 w-full" disabled={pending} onClick={() => void checkout()}>
                {pending ? "Opening…" : "Checkout"}
              </button>
              {error && (
                <p role="alert" className="lab-type text-center text-[11px] text-[var(--lab-ink)]">
                  {error}
                </p>
              )}
            </Drawer.Footer>
          )}
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
