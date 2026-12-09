/** Forwards a QA note to the local capture service, which saves the shot under QAQC/. */

const CANDIDATES = [
  process.env.QA_CAPTURE_URL,
  "http://10.0.5.1:3199",
  "http://172.17.0.1:3199",
  "http://host.docker.internal:3199",
  "http://127.0.0.1:3199",
].filter((value): value is string => Boolean(value));

export async function POST(request: Request) {
  // Development tool only. It has no auth, so it does not exist in production.
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const body = await request.text();
  let last = "The local screenshot service is not running.";
  for (const base of CANDIDATES) {
    try {
      const res = await fetch(`${base}/capture`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(70000),
      });
      const data = (await res.json()) as { error?: string };
      if (res.ok && !data.error) return Response.json(data);
      last = data.error || `Capture failed (${res.status}).`;
    } catch (error) {
      last = error instanceof Error ? error.message : last;
    }
  }
  return Response.json({ error: last }, { status: 502 });
}
