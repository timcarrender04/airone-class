"use client";

import { useEffect, useState } from "react";

const HIDDEN_KEY = "airone-qa-hidden";

/**
 * On-page QA panel for local development. Providers does not mount it in production.
 * A screenshot pass opens the same URL with ?qa=0 and this panel stays off the image.
 * Hide collapses it for the rest of the browser session; a corner button opens it again.
 */
export function QaOverlay() {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(true);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("Write what needs to change, then save.");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setEnabled(params.get("qa") !== "0");
    setOpen(sessionStorage.getItem(HIDDEN_KEY) !== "1");
  }, []);

  function hide() {
    sessionStorage.setItem(HIDDEN_KEY, "1");
    setOpen(false);
  }

  function reveal() {
    sessionStorage.removeItem(HIDDEN_KEY);
    setOpen(true);
  }

  if (!enabled) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={reveal}
        className="lab-type fixed right-3 bottom-3 z-30 border border-[var(--lab-rule-strong)] bg-white px-2 py-1 text-[12px] text-[var(--lab-ink)] shadow-[0_18px_40px_-24px_#14110d]"
      >
        QA
      </button>
    );
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const text = note.trim();
    if (!text) {
      setStatus("Write what needs to change before saving.");
      return;
    }
    setPending(true);
    setStatus("Saving the screenshot…");
    try {
      const res = await fetch("/api/qa", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: window.location.href,
          note: text,
          viewport: window.innerWidth < 700 ? "mobile" : "desktop",
        }),
      });
      const data = (await res.json()) as { error?: string; item?: { file: string } };
      if (!res.ok || data.error) {
        setStatus(data.error || "Could not save.");
        return;
      }
      setNote("");
      setStatus(`Saved ${data.item?.file ?? "the note"} locally.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="lab-type fixed right-3 bottom-3 z-30 flex w-[min(300px,calc(100vw-24px))] flex-col gap-2 border border-[var(--lab-rule-strong)] bg-white p-3 text-[var(--lab-ink)] shadow-[0_18px_40px_-24px_#14110d]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="lab-title text-[14px]">QA</p>
        <button type="button" onClick={hide} className="text-[12px] underline underline-offset-2">
          Hide
        </button>
      </div>
      <label className="sr-only" htmlFor="qa-note">
        What needs to change
      </label>
      <textarea
        id="qa-note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="What needs to change on this screen"
        className="min-h-[96px] resize-y border border-[var(--lab-rule)] bg-white px-2 py-2 text-[13px] outline-none"
      />
      <button type="submit" className="lab-btn h-9" disabled={pending}>
        {pending ? "Saving…" : "Save screenshot and note"}
      </button>
      <p className="text-[12px] text-[var(--lab-grey)]">{status}</p>
    </form>
  );
}
