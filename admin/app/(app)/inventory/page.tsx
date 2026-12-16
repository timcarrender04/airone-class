"use client";

import { Button, Input, Label, TextArea, TextField, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useState } from "react";
import { Dialog, Badge, ErrorNote, LinkRow, Loading, PageHeader, Panel, Stat } from "@/components/ui";
import { api, type DeviceStock, type Pool } from "@/lib/api";
import { ml } from "@/lib/format";
import { useAction, useApi } from "@/lib/use-api";
import { StockDialog } from "./stock-dialog";

export default function InventoryPage() {
  const { data, error, reload } = useApi<{ fillLossPct: number; salesWindowDays: number; pools: Pool[]; devices: DeviceStock[] }>("/admin/inventory");
  const [device, setDevice] = useState<DeviceStock | null>(null);
  const [stockPool, setStockPool] = useState<Pool | null>(null);
  const pools = (data?.pools ?? []).filter((p) => p.status === "active");
  const sizes = pools[0]?.sizes.map((s) => s.size) ?? [];
  const toReorder = pools.filter((p) => p.reorder.belowReorderPoint);
  const devices = data?.devices ?? [];

  return (
    <>
      <PageHeader title="Inventory" eyebrow="Oil by volume, per fragrance" />
      <ErrorNote>{error?.message}</ErrorNote>
      {!data && !error && <Loading />}
      {data && (
        <div className="flex flex-col gap-6">
          <div className="stat-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Oil on hand" value={ml(Math.round(pools.reduce((s, p) => s + p.onHandMl, 0)))} hint={`${pools.length} fragrances`} />
            <Stat
              label="Held"
              value={ml(Math.round(pools.reduce((s, p) => s + p.reservedMl, 0)))}
              hint={`${ml(Math.round(pools.reduce((s, p) => s + p.reservedForSubscriptionsMl, 0)))} for subscribers`}
            />
            <Stat label="To reorder" value={toReorder.length} tone={toReorder.length ? "warn" : undefined} hint="At or below reorder point" />
            <Stat label="Fill loss" value={`${data.fillLossPct}%`} hint="Added to every bottle" />
          </div>

          <Panel padded={false}>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fragrance</th>
                    <th>Supplier name</th>
                    <th className="right">On hand</th>
                    <th className="right">Held</th>
                    <th className="right">Available</th>
                    {sizes.map((s) => (
                      <th key={s} className="right">
                        {s}
                      </th>
                    ))}
                    <th className="right">Sold / day</th>
                    <th className="right">Cover</th>
                    <th>Reorder</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pools.map((p) => (
                    <LinkRow key={p.poolId} href={`/inventory/${p.poolId}`}>
                      <td className="whitespace-nowrap">
                        {p.label}
                        {p.inspiredBy && <div className="text-[12px] text-smoke">{p.inspiredBy}</div>}
                      </td>
                      <td className="whitespace-nowrap text-smoke">{p.internalRef ?? "—"}</td>
                      <td className="right num">{ml(p.onHandMl)}</td>
                      <td className="right num text-smoke">{ml(p.reservedMl)}</td>
                      <td className={`right num font-medium ${p.overCommitted ? "text-[var(--tone-bad)]" : ""}`}>{ml(p.availableMl)}</td>
                      {p.sizes.map((s) => (
                        <td key={s.size} className="right num">
                          {s.sellable}
                        </td>
                      ))}
                      <td className="right num text-smoke">{p.reorder.dailyMlSold ? ml(p.reorder.dailyMlSold) : "—"}</td>
                      <td className="right num">{p.reorder.daysOfCover === null ? "—" : `${p.reorder.daysOfCover} d`}</td>
                      <td>
                        {p.overCommitted ? (
                          <Badge tone="bad">Over-promised</Badge>
                        ) : p.reorder.belowReorderPoint ? (
                          <Badge tone="warn">Order {ml(p.reorder.suggestedOrderMl)}</Badge>
                        ) : (
                          <span className="text-[12px] text-smoke">OK</span>
                        )}
                      </td>
                      <td className="right" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="tertiary" onPress={() => setStockPool(p)}>
                          Receive or adjust…
                        </Button>
                      </td>
                    </LinkRow>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <p className="text-[12px] text-smoke">
            Bottle columns show how many more of each size can be sold from available oil. Sales rate is the last {data.salesWindowDays} days.
            Essentials are named for the hotel or fragrance in the master guide. The supplier column is the oil itself.
          </p>

          <Panel title="Diffusers" padded={false}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Machine</th>
                  <th className="right">On hand</th>
                  <th className="right">Held</th>
                  <th className="right">Available</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.deviceId}>
                    <td>{d.name.replace("Aironé ", "")}</td>
                    <td className="right num">{d.onHand}</td>
                    <td className="right num text-smoke">{d.reserved}</td>
                    <td className="right num font-medium">{d.available}</td>
                    <td className="right">
                      <Button size="sm" variant="tertiary" onPress={() => setDevice(d)}>
                        Receive or adjust…
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <p className="text-[12px] text-smoke">A paid order takes the machines off this count. A full refund puts them back.</p>
        </div>
      )}
      {stockPool && <StockDialog pool={stockPool} onClose={() => setStockPool(null)} onDone={reload} />}
      {device && <DeviceDialog device={device} onClose={() => setDevice(null)} onDone={reload} />}
    </>
  );
}

function DeviceDialog({ device, onClose, onDone }: { device: DeviceStock; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<"receive" | "remove" | "add">("receive");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const action = useAction();
  const value = Number(amount);
  const valid = /^\d+$/.test(amount) && value > 0 && note.trim().length >= 3;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${device.name}: change stock`}
      confirmLabel={kind === "remove" ? `Remove ${amount || 0}` : `Add ${amount || 0}`}
      danger={kind === "remove"}
      pending={action.pending}
      confirmDisabled={!valid}
      onConfirm={() =>
        action.run(async () => {
          await api(`/admin/inventory/devices/${device.deviceId}/adjust`, {
            method: "POST",
            body: { delta: kind === "remove" ? -value : value, reason: kind === "receive" ? "receive" : "adjustment", note: note.trim() },
          });
          onClose();
          onDone();
        })
      }
    >
      <ToggleButtonGroup
        aria-label="Kind of change"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[kind]}
        onSelectionChange={(keys) => setKind([...keys][0] as typeof kind)}
        size="sm"
      >
        <ToggleButton id="receive">Received</ToggleButton>
        <ToggleButton id="remove">Remove (count)</ToggleButton>
        <ToggleButton id="add">Add (count)</ToggleButton>
      </ToggleButtonGroup>
      <TextField value={amount} onChange={setAmount} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Units</Label>
        <Input inputMode="numeric" placeholder="e.g. 4" className="num" />
      </TextField>
      <TextField value={note} onChange={setNote} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Note</Label>
        <TextArea rows={2} placeholder={kind === "receive" ? "e.g. Shipment arrived, 4 Home units" : "e.g. Counted the shelf"} />
      </TextField>
      <p className="text-[11px] text-smoke">Kept permanently in the history with your name. Currently {device.onHand} on hand.</p>
      <ErrorNote>{action.error}</ErrorNote>
    </Dialog>
  );
}
