"use client";

import { Input, Label, TextArea, TextField, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useState } from "react";
import { Dialog, ErrorNote } from "@/components/ui";
import { api, type Pool } from "@/lib/api";
import { ml } from "@/lib/format";
import { useAction } from "@/lib/use-api";

export function StockDialog({ pool, onClose, onDone }: { pool: Pool; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<"receive" | "remove" | "add">("receive");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const action = useAction();
  const value = Number(amount);
  const valid = amount !== "" && Number.isFinite(value) && value > 0 && Math.round(value * 10) === value * 10 && note.trim().length >= 3;

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${pool.label}: change stock`}
      confirmLabel={kind === "remove" ? `Remove ${amount || 0} mL` : `Add ${amount || 0} mL`}
      danger={kind === "remove"}
      pending={action.pending}
      confirmDisabled={!valid}
      onConfirm={() =>
        action.run(async () => {
          await api(`/admin/inventory/${pool.poolId}/adjust`, {
            method: "POST",
            body: { deltaMl: kind === "remove" ? -value : value, reason: kind === "receive" ? "receive" : "adjustment", note: note.trim() },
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
        onSelectionChange={(k) => setKind([...k][0] as typeof kind)}
        size="sm"
      >
        <ToggleButton id="receive">Oil received</ToggleButton>
        <ToggleButton id="remove">Remove (spill, count)</ToggleButton>
        <ToggleButton id="add">Add (count)</ToggleButton>
      </ToggleButtonGroup>
      <TextField value={amount} onChange={setAmount} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Millilitres</Label>
        <Input inputMode="decimal" placeholder="e.g. 5000" className="num" />
      </TextField>
      <TextField value={note} onChange={setNote} className="flex flex-col gap-1.5">
        <Label className="text-[12px] font-medium">Note</Label>
        <TextArea rows={2} placeholder={kind === "receive" ? "e.g. Supplier delivery, invoice 4471" : "e.g. Spill while decanting"} />
      </TextField>
      <p className="text-[11px] text-smoke">Kept permanently in the history with your name. Currently {ml(pool.onHandMl)} on hand.</p>
      <ErrorNote>{action.error}</ErrorNote>
    </Dialog>
  );
}
