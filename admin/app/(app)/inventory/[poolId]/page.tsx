"use client";

import { Button, Input, Label, TextField } from "@heroui/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useStaff } from "@/components/session";
import { Badge, Dialog, ErrorNote, KeyValue, Loading, PageHeader, Panel, Stat } from "@/components/ui";
import { api, type Movement, type Pool } from "@/lib/api";
import { dateTime, ml, signedMl } from "@/lib/format";
import { useAction, useApi } from "@/lib/use-api";
import { StockDialog } from "../stock-dialog";

const REASON: Record<Movement["reason"], string> = {
  receive: "Received",
  sale: "Sold",
  adjustment: "Adjusted",
  bottling: "Bottling",
  reservation: "Held",
  release: "Hold released",
  return: "Returned",
};

export default function PoolPage() {
  const { poolId } = useParams<{ poolId: string }>();
  const inventory = useApi<{ pools: Pool[] }>("/admin/inventory");
  const ledger = useApi<{ movements: Movement[] }>(`/admin/inventory/${poolId}/movements`);
  const staff = useStaff();
  const [stockOpen, setStockOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pool = inventory.data?.pools.find((p) => p.poolId === poolId);
  const reload = () => {
    inventory.reload();
    ledger.reload();
  };

  const error = inventory.error ?? ledger.error;
  if (error) return <ErrorNote>{error.message}</ErrorNote>;
  if (!inventory.data) return <Loading />;
  if (!pool) return <ErrorNote>That fragrance was not found.</ErrorNote>;

  return (
    <>
      <PageHeader
        back={{ href: "/inventory", label: "Inventory" }}
        eyebrow={pool.internalRef ? `Supplier name: ${pool.internalRef}` : "Oil pool"}
        title={pool.label}
        actions={
          <Button variant="primary" onPress={() => setStockOpen(true)}>
            Receive or adjust…
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <div className="stat-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="On hand" value={ml(pool.onHandMl)} />
          <Stat label="Held" value={ml(pool.reservedMl)} hint={`${ml(pool.reservedForSubscriptionsMl)} for subscribers`} />
          <Stat label="Available" value={ml(pool.availableMl)} tone={pool.overCommitted ? "bad" : pool.reorder.belowReorderPoint ? "warn" : undefined} />
          <Stat label="Sellable" value={pool.sizes.map((s) => s.sellable).join(" / ")} hint={pool.sizes.map((s) => s.size).join(" / ")} />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <Panel title="History" padded={false}>
            {!ledger.data ? (
              <Loading />
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Movement</th>
                      <th className="right">On hand</th>
                      <th className="right">Held</th>
                      <th>By / for</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.data.movements.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap text-smoke">{dateTime(m.createdAt)}</td>
                        <td>
                          {REASON[m.reason]}
                          {m.note && <div className="text-[12px] text-smoke">{m.note}</div>}
                        </td>
                        <td className={`right num ${m.deltaMl < 0 ? "" : m.deltaMl > 0 ? "text-[var(--tone-ok)]" : "text-smoke"}`}>{m.deltaMl ? signedMl(m.deltaMl) : "—"}</td>
                        <td className="right num text-smoke">{m.reservedDeltaMl ? signedMl(m.reservedDeltaMl) : "—"}</td>
                        <td className="text-[12px] whitespace-nowrap">
                          {m.orderId ? (
                            <Link className="underline decoration-ash underline-offset-2" href={`/orders/${m.orderId}`}>
                              Order
                            </Link>
                          ) : m.subscriptionId ? (
                            <Link className="underline decoration-ash underline-offset-2" href={`/subscriptions/${m.subscriptionId}`}>
                              Subscription
                            </Link>
                          ) : (
                            <span className="text-smoke">{m.actorEmail ?? "—"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="flex flex-col gap-6">
            <Panel
              title="Reorder"
              actions={
                staff.role === "owner" && (
                  <Button size="sm" variant="ghost" onPress={() => setSettingsOpen(true)}>
                    Settings
                  </Button>
                )
              }
            >
              <div className="mb-4">
                {pool.overCommitted ? (
                  <Badge tone="bad">More oil promised than on hand</Badge>
                ) : pool.reorder.belowReorderPoint ? (
                  <Badge tone="warn">Time to reorder</Badge>
                ) : (
                  <Badge tone="ok">Above reorder point</Badge>
                )}
              </div>
              <KeyValue
                rows={[
                  ["Sold, 30 days", ml(pool.soldLast30DaysMl)],
                  ["Per day", ml(pool.reorder.dailyMlSold)],
                  ["Days of cover", pool.reorder.daysOfCover === null ? "No recent sales" : `${pool.reorder.daysOfCover} days`],
                  ["Lead time", `${pool.leadTimeDays} days + ${pool.safetyDays} safety`],
                  ["Reorder point", ml(pool.reorder.reorderPointMl)],
                  ["Suggested order", <strong key="s" className="font-medium">{pool.reorder.suggestedOrderMl ? ml(pool.reorder.suggestedOrderMl) : "None needed"}</strong>],
                ]}
              />
              <p className="mt-4 text-[11px] leading-relaxed text-smoke">
                Reorder point = daily sales × (lead time + safety days) + oil held for subscribers. The suggestion also covers one more month of sales.
              </p>
            </Panel>
            <Panel title="Bottles">
              <KeyValue rows={pool.sizes.map((s) => [s.size, `${ml(s.mlPerUnit)} each · ${s.sellable} sellable`])} />
            </Panel>
          </div>
        </div>
      </div>

      {stockOpen && <StockDialog pool={pool} onClose={() => setStockOpen(false)} onDone={reload} />}
      {settingsOpen && <SettingsDialog pool={pool} onClose={() => setSettingsOpen(false)} onDone={reload} />}
    </>
  );
}

function SettingsDialog({ pool, onClose, onDone }: { pool: Pool; onClose: () => void; onDone: () => void }) {
  const [lead, setLead] = useState(String(pool.leadTimeDays));
  const [safety, setSafety] = useState(String(pool.safetyDays));
  const action = useAction();
  const valid = /^\d+$/.test(lead) && /^\d+$/.test(safety) && Number(lead) >= 1 && Number(lead) <= 365 && Number(safety) <= 180;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${pool.label}: reorder settings`}
      confirmLabel="Save"
      pending={action.pending}
      confirmDisabled={!valid}
      onConfirm={() =>
        action.run(async () => {
          await api(`/admin/inventory/${pool.poolId}/settings`, { method: "PATCH", body: { leadTimeDays: Number(lead), safetyDays: Number(safety) } });
          onClose();
          onDone();
        })
      }
    >
      <TextField value={lead} onChange={setLead} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Supplier lead time (days)</Label>
        <Input inputMode="numeric" className="num" />
      </TextField>
      <TextField value={safety} onChange={setSafety} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Safety buffer (days)</Label>
        <Input inputMode="numeric" className="num" />
      </TextField>
      <ErrorNote>{action.error}</ErrorNote>
    </Dialog>
  );
}
