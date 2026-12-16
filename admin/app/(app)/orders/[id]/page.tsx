"use client";

import { Button, Input, Label, TextArea, TextField, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useStaff } from "@/components/session";
import { Badge, Dialog, ErrorNote, FulfillmentBadge, KeyValue, Loading, PageHeader, Panel, PaymentBadge } from "@/components/ui";
import { api, type DeliveryMethod, type FulfillmentStatus, type OrderDetail } from "@/lib/api";
import { addressLines, date, dateTime, money, signedMl, toCents } from "@/lib/format";
import { useAction, useApi } from "@/lib/use-api";

const STEPS: { id: FulfillmentStatus; label: string; at: keyof OrderDetail }[] = [
  { id: "unfulfilled", label: "Paid", at: "paidAt" },
  { id: "packed", label: "Packed", at: "packedAt" },
  { id: "shipped", label: "Shipped", at: "shippedAt" },
  { id: "delivered", label: "Delivered", at: "deliveredAt" },
];
const STEP_INDEX: Record<FulfillmentStatus, number> = { unfulfilled: 0, packed: 1, shipped: 2, delivered: 3 };

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: order, error, reload } = useApi<OrderDetail>(`/admin/orders/${id}`);
  const staff = useStaff();
  const [refundOpen, setRefundOpen] = useState(false);

  if (error) return <ErrorNote>{error.message}</ErrorNote>;
  if (!order) return <Loading />;

  const refundable = order.refundableCents > 0;
  return (
    <>
      <PageHeader
        back={{ href: "/orders", label: "Orders" }}
        eyebrow={`Placed ${dateTime(order.createdAt)}`}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Order #{order.orderNumber}
            <span className="flex gap-1.5 font-sans">
              <PaymentBadge status={order.status} refundedCents={order.refundedCents} />
              {order.status === "paid" && <FulfillmentBadge status={order.fulfillmentStatus} />}
              {order.subscription && <Badge tone="gold">Subscription refill</Badge>}
            </span>
          </span>
        }
        actions={
          refundable &&
          (staff.role === "owner" ? (
            <Button variant="secondary" onPress={() => setRefundOpen(true)}>
              Refund…
            </Button>
          ) : (
            <span className="text-xs text-smoke">Refunds: owner only</span>
          ))
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <ItemsPanel order={order} />
          <FulfillmentPanel order={order} onChange={reload} />
          <TimelinePanel order={order} onChange={reload} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Customer">
            <KeyValue
              rows={[
                ["Name", order.customerName ?? "—"],
                [
                  "Email",
                  order.customerKey ? (
                    <Link className="underline decoration-ash underline-offset-2 hover:decoration-ink" href={`/customers/${encodeURIComponent(order.customerKey)}`}>
                      {order.email}
                    </Link>
                  ) : (
                    "—"
                  ),
                ],
                ["Account", order.account ? "Signed in" : "Guest checkout"],
              ]}
            />
          </Panel>
          <Panel title="Ship to">
            {order.shippingAddress ? (
              <address className="text-[13px] leading-relaxed not-italic">
                {order.customerName && <div className="font-medium">{order.customerName}</div>}
                {addressLines(order.shippingAddress).map((l) => (
                  <div key={l}>{l}</div>
                ))}
              </address>
            ) : (
              <p className="text-[13px] text-smoke">No address yet.</p>
            )}
          </Panel>
          <Panel title="Payment">
            <KeyValue
              rows={[
                ["Paid", order.paidAt ? dateTime(order.paidAt) : "Not paid"],
                ["Stripe", <span key="s" className="font-mono text-[11px] break-all">{order.stripePaymentIntentId ?? order.stripeInvoiceId ?? "—"}</span>],
                ...(order.subscription
                  ? ([[
                      "Subscription",
                      <Link key="sub" className="underline decoration-ash underline-offset-2" href={`/subscriptions/${order.subscription.id}`}>
                        {order.subscription.description} · every {order.subscription.cadenceDays} days
                      </Link>,
                    ]] as [string, React.ReactNode][])
                  : []),
              ]}
            />
          </Panel>
          <Panel title="Oil movements" padded={false}>
            {order.movements.length === 0 ? (
              <p className="px-5 py-4 text-[13px] text-smoke">None.</p>
            ) : (
              <table className="data-table">
                <tbody>
                  {order.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="capitalize">{m.reason}</td>
                      <td className="right num">{m.deltaMl !== 0 ? signedMl(m.deltaMl) : `${signedMl(m.reservedDeltaMl)} held`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      </div>

      {refundOpen && <RefundDialog order={order} onClose={() => setRefundOpen(false)} onDone={reload} />}
    </>
  );
}

function ItemsPanel({ order }: { order: OrderDetail }) {
  return (
    <Panel title="Items" padded={false}>
      <table className="data-table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="right">Qty</th>
            <th className="right">Price</th>
            <th className="right">Line</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id}>
              <td>
                {i.description}
                {i.internalRef && <span className="ml-2 text-[12px] text-smoke">{i.internalRef}</span>}
                {i.restockedQuantity > 0 && (
                  <span className="ml-2">
                    <Badge>{i.restockedQuantity} returned to stock</Badge>
                  </span>
                )}
              </td>
              <td className="right num">{i.quantity}</td>
              <td className="right num">{money(i.unitPriceCents)}</td>
              <td className="right num">{money(i.unitPriceCents * i.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto flex max-w-[300px] flex-col gap-1.5 px-5 py-4 text-[13px]">
        <Row label="Subtotal" value={money(order.subtotalCents)} />
        <Row label="Paid" value={money(order.totalCents)} strong />
        {order.refundedCents > 0 && <Row label="Refunded" value={`− ${money(order.refundedCents)}`} tone="bad" />}
      </div>
    </Panel>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "bad" }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? "font-medium" : ""} ${tone === "bad" ? "text-[var(--tone-bad)]" : ""}`}>
      <span className={strong ? "" : "text-smoke"}>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

function FulfillmentPanel({ order, onChange }: { order: OrderDetail; onChange: () => void }) {
  const [method, setMethod] = useState<DeliveryMethod>(order.deliveryMethod);
  const [tracking, setTracking] = useState(order.trackingNumber ?? "");
  const [backOpen, setBackOpen] = useState(false);
  const [backNote, setBackNote] = useState("");
  const action = useAction();

  if (order.status !== "paid") {
    return (
      <Panel title="Fulfilment">
        <p className="text-[13px] text-smoke">
          {order.status === "refunded" ? "Refunded in full: nothing to ship." : order.status === "pending" ? "Waiting for payment." : "Cancelled before payment."}
        </p>
      </Panel>
    );
  }

  const current = STEP_INDEX[order.fulfillmentStatus];
  const shipped = current >= 2;
  const local = method === "local_delivery";
  const move = (status: FulfillmentStatus, note?: string) =>
    action.run(async () => {
      await api(`/admin/orders/${order.id}/fulfillment`, {
        method: "POST",
        body: { status, method, ...(local ? {} : { trackingNumber: tracking }), ...(note ? { note } : {}) },
      });
      setBackOpen(false);
      setBackNote("");
      onChange();
    });
  const previous = STEPS[current - 1];

  return (
    <Panel title="Fulfilment">
      {/* Progress */}
      <ol className="mb-6 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => {
          const done = i <= current;
          const at = order[s.at] as string | null;
          return (
            <li key={s.id} className="flex flex-col gap-1.5">
              <span className={`h-1 rounded-full ${done ? "bg-ink" : "bg-track"}`} />
              <span className={`text-[12px] ${done ? "font-medium" : "text-smoke"}`}>{s.label}</span>
              <span className="text-[11px] text-smoke">{done && at ? date(at) : ""}</span>
            </li>
          );
        })}
      </ol>

      {!shipped && (
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 text-[12px] font-medium">Delivery</p>
            <ToggleButtonGroup
              aria-label="Delivery method"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[method]}
              onSelectionChange={(keys) => setMethod([...keys][0] as DeliveryMethod)}
              size="sm"
            >
              <ToggleButton id="ups">UPS</ToggleButton>
              <ToggleButton id="local_delivery">Bell County hand delivery</ToggleButton>
            </ToggleButtonGroup>
          </div>
          {!local && (
            <TextField value={tracking} onChange={setTracking} className="flex max-w-sm flex-col gap-1.5">
              <Label className="text-[12px] font-medium">UPS tracking number</Label>
              <Input placeholder="1Z…" className="font-mono" />
              <p className="text-[11px] text-smoke">Create the label on ups.com, then paste the number here.</p>
            </TextField>
          )}
          <div className="flex flex-wrap gap-2">
            {current === 0 && (
              <Button variant="secondary" onPress={() => move("packed")} isPending={action.pending}>
                Mark packed
              </Button>
            )}
            <Button variant="primary" onPress={() => move("shipped")} isPending={action.pending} isDisabled={!local && !tracking.trim()}>
              {local ? "Out for hand delivery" : "Mark shipped"}
            </Button>
          </div>
        </div>
      )}

      {shipped && (
        <div className="flex flex-col gap-4">
          <KeyValue
            rows={[
              ["Method", order.deliveryMethod === "ups" ? "UPS" : "Bell County hand delivery"],
              ...(order.trackingNumber
                ? ([[
                    "Tracking",
                    <a key="t" href={order.trackingUrl ?? undefined} target="_blank" rel="noreferrer" className="font-mono underline decoration-ash underline-offset-2">
                      {order.trackingNumber} ↗
                    </a>,
                  ]] as [string, React.ReactNode][])
                : []),
            ]}
          />
          {current === 2 && (
            <div>
              <Button variant="primary" onPress={() => move("delivered")} isPending={action.pending}>
                Mark delivered
              </Button>
            </div>
          )}
        </div>
      )}

      <ErrorNote>{!backOpen && action.error}</ErrorNote>

      {previous && (
        <div className="mt-5 border-t border-line pt-4">
          <button type="button" className="text-[12px] text-smoke underline decoration-ash underline-offset-2 hover:text-ink" onClick={() => setBackOpen(true)}>
            Undo: move back to {previous.id === "unfulfilled" ? "to pack" : previous.label.toLowerCase()}
          </button>
        </div>
      )}

      <Dialog
        open={backOpen}
        onOpenChange={setBackOpen}
        title={`Move back to ${previous?.id === "unfulfilled" ? "to pack" : previous?.label.toLowerCase()}?`}
        confirmLabel="Move back"
        onConfirm={() => previous && move(previous.id, backNote.trim())}
        pending={action.pending}
        confirmDisabled={backNote.trim().length < 3}
      >
        <p className="text-smoke">The reason is kept on the order&apos;s timeline.</p>
        <TextField value={backNote} onChange={setBackNote} className="flex flex-col gap-1.5">
          <Label className="text-[12px] font-medium">Reason</Label>
          <TextArea rows={2} placeholder="e.g. Label printed with the wrong address" />
        </TextField>
        <ErrorNote>{action.error}</ErrorNote>
      </Dialog>
    </Panel>
  );
}

function TimelinePanel({ order, onChange }: { order: OrderDetail; onChange: () => void }) {
  const [note, setNote] = useState("");
  const action = useAction();
  const events = [
    ...(order.paidAt ? [{ id: "paid", type: "payment" as const, message: `Paid ${money(order.totalCents)}`, actorEmail: null, createdAt: order.paidAt }] : []),
    ...order.events,
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return (
    <Panel title="Timeline">
      <ol className="flex flex-col">
        {events.map((e, i) => (
          <li key={e.id} className="relative flex gap-3 pb-4">
            {i < events.length - 1 && <span className="absolute top-3 left-[4px] h-full w-px bg-track" />}
            <span className={`relative mt-1.5 h-[9px] w-[9px] shrink-0 rounded-full ${e.type === "note" ? "bg-champagne" : e.type === "refund" ? "bg-[var(--tone-bad)]" : "bg-ink"}`} />
            <div className="min-w-0">
              <p className={`text-[13px] ${e.type === "note" ? "rounded bg-note px-2.5 py-1.5" : ""}`}>{e.message}</p>
              <p className="mt-0.5 text-[11px] text-smoke">
                {dateTime(e.createdAt)}
                {e.actorEmail && ` · ${e.actorEmail}`}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <form
        className="mt-2 flex flex-col gap-2 border-t border-line pt-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!note.trim()) return;
          void action.run(async () => {
            await api(`/admin/orders/${order.id}/notes`, { method: "POST", body: { message: note.trim() } });
            setNote("");
            onChange();
          });
        }}
      >
        <TextField value={note} onChange={setNote} aria-label="Add a note">
          <TextArea rows={2} placeholder="Add a note for the team…" />
        </TextField>
        <ErrorNote>{action.error}</ErrorNote>
        <div>
          <Button type="submit" size="sm" variant="secondary" isPending={action.pending} isDisabled={!note.trim()}>
            Add note
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function RefundDialog({ order, onClose, onDone }: { order: OrderDetail; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState((order.refundableCents / 100).toFixed(2));
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState<Record<string, number>>({});
  const action = useAction();
  const cents = toCents(amount);
  const valid = cents !== null && cents > 0 && cents <= order.refundableCents && note.trim().length >= 3;

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Refund order #${order.orderNumber}`}
      confirmLabel={cents ? `Refund ${money(cents)}` : "Refund"}
      danger
      pending={action.pending}
      confirmDisabled={!valid}
      onConfirm={() =>
        action.run(async () => {
          await api(`/admin/orders/${order.id}/refund`, {
            method: "POST",
            body: {
              amountCents: cents,
              note: note.trim(),
              restock: Object.entries(restock)
                .filter(([, q]) => q > 0)
                .map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
            },
          });
          onClose();
          onDone();
        })
      }
    >
      <p className="text-smoke">
        The money goes back to the customer&apos;s card through Stripe. Up to {money(order.refundableCents)} can be refunded.
      </p>
      <TextField value={amount} onChange={setAmount} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Amount (USD)</Label>
        <Input inputMode="decimal" className="num" />
      </TextField>
      <TextField value={note} onChange={setNote} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Reason</Label>
        <TextArea rows={2} placeholder="e.g. Bottle arrived broken" />
      </TextField>
      <div>
        <p className="mb-1 text-[12px] font-medium">Bottles coming back unopened</p>
        <p className="mb-3 text-[11px] text-smoke">
          Their oil goes back into stock. Leave at 0 if nothing is returned.
          {order.items.some((i) => !i.poolId) ? " Diffusers come back into stock when the refund is for the full amount." : ""}
        </p>
        <div className="flex flex-col gap-2">
          {order.items.filter((i) => i.poolId).map((i) => {
            const max = i.quantity - i.restockedQuantity;
            return (
              <div key={i.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">{i.description}</span>
                <span className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={max}
                    disabled={max === 0}
                    value={restock[i.id] ?? 0}
                    onChange={(e) => setRestock({ ...restock, [i.id]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) })}
                    className="num h-8 w-16 rounded border border-[var(--field-border)] px-2 text-right"
                    aria-label={`Bottles of ${i.description} returned`}
                  />
                  <span className="w-10 text-[11px] text-smoke">of {max}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <ErrorNote>{action.error}</ErrorNote>
    </Dialog>
  );
}
