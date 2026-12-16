"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCents } from "../../_parts/catalog";
import { Footer } from "../../_parts/footer";
import { Header } from "../../_parts/header";
import { refillApi, RefillApiError, type RefillSubscription } from "./api";

function formatShipmentDate(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function statusLabel(status: RefillSubscription["status"]): string {
  if (status === "past_due") return "Past due";
  if (status === "cancelled") return "Cancelled";
  if (status === "incomplete") return "Incomplete";
  return "Active";
}

export default function RefillAccountPage() {
  const router = useRouter();
  const [refills, setRefills] = useState<RefillSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    refillApi<{ subscriptions: RefillSubscription[] }>("/account/subscriptions")
      .then((data) => {
        if (active) setRefills(data.subscriptions);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof RefillApiError && err.status === 401) {
          router.replace("/sign-in");
          return;
        }
        setError(err instanceof RefillApiError ? err.message : "Can't load your refills.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const replaceRefill = (updated: RefillSubscription) => {
    setRefills((current) => current.map((refill) => (refill.id === updated.id ? updated : refill)));
  };

  const runAction = async (refill: RefillSubscription, action: "skip" | "cancel") => {
    setBusy(`${action}:${refill.id}`);
    setRowErrors((current) => ({ ...current, [refill.id]: "" }));
    try {
      const updated = await refillApi<RefillSubscription>(`/account/subscriptions/${refill.id}/${action}`, { method: "POST" });
      replaceRefill(updated);
      if (action === "cancel") setConfirmCancelId(null);
    } catch (err) {
      setRowErrors((current) => ({
        ...current,
        [refill.id]: err instanceof RefillApiError ? err.message : "The request could not be completed.",
      }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Header />
      <main className="lab-gutter mx-auto max-w-6xl py-12 md:py-16">
        <div className="border-b border-[var(--lab-rule)] pb-8">
          <p className="lab-type text-[12px] text-[var(--lab-grey)]">Account</p>
          <h1 className="lab-title mt-2 text-[32px] md:text-[42px]">Your refills</h1>
        </div>

        {loading && (
          <p className="lab-type py-12 text-[13px] text-[var(--lab-grey)]">Loading your refills…</p>
        )}

        {!loading && error && (
          <p className="lab-type border-b border-[var(--lab-rule)] py-10 text-[13px] text-[var(--lab-grey)]">{error}</p>
        )}

        {!loading && !error && refills.length === 0 && (
          <div className="border-b border-[var(--lab-rule)] py-14">
            <p className="lab-title text-[20px]">No refill yet</p>
            <p className="lab-type mt-3 max-w-xl text-[13px] leading-relaxed text-[var(--lab-grey)]">
              You do not have a subscription refill yet.
            </p>
          </div>
        )}

        {!loading && !error && refills.length > 0 && (
          <div className="lab-grid mt-8">
            {refills.map((refill) => {
              const confirmingCancel = confirmCancelId === refill.id;
              const isBusy = busy?.endsWith(`:${refill.id}`) ?? false;
              return (
                <article key={refill.id} className="bg-white p-6 md:p-8">
                  <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="lab-type text-[11px] uppercase text-[var(--lab-grey)]">Refill</p>
                      <h2 className="lab-title mt-2 text-[22px]">{refill.description}</h2>
                    </div>
                    <div className="text-right">
                      <p className="lab-type text-[10px] text-[var(--lab-grey)]">Unit price</p>
                      <p className="lab-title mt-1 text-[18px]">{formatCents(refill.unitPriceCents)}</p>
                    </div>
                  </div>

                  <dl className="lab-grid mt-6 grid grid-cols-1 sm:grid-cols-2">
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Quantity</dt>
                      <dd className="lab-title mt-1 text-[14px]">{refill.quantity}</dd>
                    </div>
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Cadence</dt>
                      <dd className="lab-title mt-1 text-[14px]">{refill.cadenceDays} days</dd>
                    </div>
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Status</dt>
                      <dd className="lab-title mt-1 text-[14px]">{statusLabel(refill.status)}</dd>
                    </div>
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Next shipment</dt>
                      <dd className="lab-title mt-1 text-[14px]">{formatShipmentDate(refill.nextShipmentAt)}</dd>
                    </div>
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Next shipment skipped</dt>
                      <dd className="lab-title mt-1 text-[14px]">{refill.nextShipmentSkipped ? "Yes" : "No"}</dd>
                    </div>
                    <div className="p-4">
                      <dt className="lab-type text-[10px] text-[var(--lab-grey)]">Refill paused</dt>
                      <dd className="lab-title mt-1 text-[14px]">{refill.paused ? "Yes" : "No"}</dd>
                    </div>
                  </dl>

                  {refill.cancelAtPeriodEnd && (
                    <p className="lab-type mt-4 text-[12px] text-[var(--lab-grey)]">Cancellation is scheduled for the end of the billing period.</p>
                  )}

                  {rowErrors[refill.id] && (
                    <p role="alert" className="lab-type mt-4 text-[12px] text-[var(--lab-grey)]">{rowErrors[refill.id]}</p>
                  )}

                  <div className="mt-6 flex flex-wrap gap-3">
                    {refill.canSkip && (
                      <button
                        type="button"
                        className="lab-btn lab-btn-line"
                        disabled={isBusy}
                        onClick={() => void runAction(refill, "skip")}
                      >
                        {busy === `skip:${refill.id}` ? "Skipping…" : "Skip next shipment"}
                      </button>
                    )}

                    {!confirmingCancel && refill.status !== "cancelled" && !refill.cancelAtPeriodEnd && (
                      <button
                        type="button"
                        className="lab-btn lab-btn-line"
                        disabled={isBusy}
                        onClick={() => setConfirmCancelId(refill.id)}
                      >
                        Cancel
                      </button>
                    )}

                    {confirmingCancel && (
                      <>
                        <button
                          type="button"
                          className="lab-btn"
                          disabled={isBusy}
                          onClick={() => void runAction(refill, "cancel")}
                        >
                          {busy === `cancel:${refill.id}` ? "Cancelling…" : "Confirm cancellation"}
                        </button>
                        <button
                          type="button"
                          className="lab-btn lab-btn-line"
                          disabled={isBusy}
                          onClick={() => setConfirmCancelId(null)}
                        >
                          Keep refill
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
