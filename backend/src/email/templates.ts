/** Customer-facing order mail. No oil volumes, pool ids, or staff notes. */

export type OrderEmailKind = "confirmation" | "shipped" | "delivered" | "refund";

export interface OrderEmailInput {
  kind: OrderEmailKind;
  orderNumber: number;
  customerName: string | null;
  items: { description: string; quantity: number; unitPriceCents: number }[];
  totalCents: number | null;
  shippingAddress: unknown;
  accountUrl: string;
  subscription: boolean;
  trackingUrl: string | null;
  localDelivery: boolean;
  refund?: { amountCents: number; full: boolean };
}

export function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function firstName(name: string | null) {
  const word = name?.trim().split(/\s+/)[0];
  return word || null;
}

function addressLines(address: unknown): string[] {
  if (!address || typeof address !== "object") return [];
  const a = address as Record<string, unknown>;
  const text = (key: string) => (typeof a[key] === "string" ? a[key].trim() : "");
  const city = [text("city"), [text("state"), text("postal_code")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [text("line1"), text("line2"), city, text("country")].filter(Boolean);
}

function lede(input: OrderEmailInput): string {
  if (input.kind === "confirmation") {
    return input.subscription
      ? "This bottle is your subscription delivery. We'll prepare it now."
      : "We'll prepare it now.";
  }
  if (input.kind === "shipped") {
    return input.localDelivery ? "We'll bring this to you in Bell County." : "You can follow the parcel below.";
  }
  if (input.kind === "delivered") {
    return input.localDelivery ? "It was brought to you in Bell County." : "Your order was delivered.";
  }
  const amount = dollars(input.refund?.amountCents ?? 0);
  return input.refund?.full
    ? `We refunded ${amount}, the full amount of this order, to your original payment method.`
    : `We refunded ${amount} to your original payment method. The rest of the order stands.`;
}

function headline(input: OrderEmailInput) {
  if (input.kind === "confirmation") return "Thank you. We have your order.";
  if (input.kind === "shipped") return "Your order is on its way.";
  if (input.kind === "delivered") return "Your order was delivered.";
  return "Your refund is on its way.";
}

function subject(input: OrderEmailInput) {
  const label = `Aironé order #${input.orderNumber}`;
  if (input.kind === "shipped") return `Your ${label} has shipped`;
  if (input.kind === "delivered") return `Your ${label} was delivered`;
  if (input.kind === "refund") return `Refund for ${label}`;
  return `Your ${label}`;
}

export function renderOrderEmail(input: OrderEmailInput): { subject: string; text: string; html: string } {
  const title = headline(input);
  const body = lede(input);
  const hello = firstName(input.customerName);
  const lines = input.items.map((item) => ({
    label: `${item.description} × ${item.quantity}`,
    amount: dollars(item.unitPriceCents * item.quantity),
  }));
  const total = input.totalCents === null ? null : dollars(input.totalCents);
  const shipTo = [input.customerName?.trim(), ...addressLines(input.shippingAddress)].filter((line): line is string => Boolean(line));
  const track = input.trackingUrl;

  const text = [
    hello ? `Hello ${hello},` : "Hello,",
    "",
    title,
    body,
    "",
    `Order #${input.orderNumber}`,
    ...lines.map((line) => `${line.label} — ${line.amount}`),
    total ? `Total paid ${total}` : null,
    shipTo.length ? `\nShips to\n${shipTo.join("\n")}` : null,
    track ? `\nTrack your parcel: ${track}` : null,
    "",
    `Your orders: ${input.accountUrl}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const rows = lines
    .map(
      (line) =>
        `<tr><td style="padding:10px 0;border-top:1px solid #eeeae4;font-family:Inter,Arial,Helvetica,sans-serif;font-size:14px;color:#14110d;">${escapeHtml(line.label)}</td><td align="right" style="padding:10px 0;border-top:1px solid #eeeae4;font-family:Inter,Arial,Helvetica,sans-serif;font-size:14px;color:#14110d;">${escapeHtml(line.amount)}</td></tr>`,
    )
    .join("");
  const totalRow = total
    ? `<tr><td style="padding:12px 0;border-top:1px solid #e8d2a4;font-family:Inter,Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#8a6a3a;">Total paid</td><td align="right" style="padding:12px 0;border-top:1px solid #e8d2a4;font-family:Inter,Arial,Helvetica,sans-serif;font-size:14px;color:#14110d;">${escapeHtml(total)}</td></tr>`
    : "";
  const address = shipTo.length
    ? `<p style="margin:28px 0 0;font-family:Inter,Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#6b6258;">Ships to<br>${shipTo.map(escapeHtml).join("<br>")}</p>`
    : "";
  const trackBlock = track
    ? `<p style="margin:28px 0 0;" align="center"><a href="${escapeHtml(track)}" style="display:inline-block;padding:14px 28px;background:#14110d;color:#fafafa;text-decoration:none;font-family:Inter,Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;">Track parcel</a></p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject(input))}</title>
</head>
<body style="margin:0;padding:0;background:#fafafa;color:#14110d;">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(body)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:40px 16px 48px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-collapse:collapse;">
          <tr><td align="center" style="font-family:Georgia,'Times New Roman',serif;font-size:42px;line-height:1;color:#b8935a;">É</td></tr>
          <tr><td align="center" style="padding:14px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.32em;color:#14110d;">AIRONÉ</td></tr>
          <tr><td align="center" style="padding:22px 0 0;"><div style="width:72px;height:1px;background:#b8935a;font-size:0;line-height:0;">&nbsp;</div></td></tr>
          <tr><td style="padding:28px 8px 0;font-family:Georgia,'Times New Roman',serif;font-size:32px;font-style:italic;line-height:1.2;color:#14110d;">${escapeHtml(title)}</td></tr>
          <tr><td style="padding:16px 8px 0;font-family:Inter,Arial,Helvetica,sans-serif;font-size:15px;font-weight:300;line-height:1.6;color:#6b6258;">${hello ? `Hello ${escapeHtml(hello)}, ` : ""}${escapeHtml(body)}</td></tr>
          <tr><td style="padding:28px 8px 0;font-family:Inter,Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#8a6a3a;">Order #${input.orderNumber}</td></tr>
          <tr><td style="padding:8px 8px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}${totalRow}</table>${address}${trackBlock}</td></tr>
          <tr><td align="center" style="padding:36px 8px 0;font-family:Inter,Arial,Helvetica,sans-serif;font-size:13px;"><a href="${escapeHtml(input.accountUrl)}" style="color:#8a6a3a;text-decoration:none;">Your orders</a></td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: subject(input), text, html };
}
