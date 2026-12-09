/**
 * Account calls go to the storefront, which proxies /api/auth/* and /api/account/*
 * to the API. The session cookie stays on this origin.
 */

export type AccountUser = { id: string; email: string; name: string };

/** The API's own words, when it sent any. */
export function apiErrorMessage(data: unknown, status: number): string {
  if (!data || typeof data !== "object") return `Request failed (${status})`;
  const body = data as { message?: unknown; code?: unknown; error?: unknown };
  const nested = body.error && typeof body.error === "object" ? (body.error as { message?: unknown }).message : undefined;
  const message = body.message ?? nested ?? (typeof body.error === "string" ? body.error : null);
  if (typeof message === "string" && message.trim()) return message;
  if (typeof body.code === "string" && body.code.trim()) return body.code;
  return `Request failed (${status})`;
}

export async function authRequest(path: string, body: Record<string, string>): Promise<AccountUser> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the API. Is it running?");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(apiErrorMessage(data, res.status));

  const session = await fetch("/api/auth/get-session", { credentials: "include" });
  const current = await session.json().catch(() => null);
  const user = current?.user as AccountUser | undefined;
  if (!session.ok || !user?.email) {
    throw new Error("The account was saved, but this browser did not keep the session.");
  }
  return user;
}

export async function currentAccount(): Promise<AccountUser | null> {
  const session = await fetch("/api/auth/get-session", { credentials: "include" });
  const current = await session.json().catch(() => null);
  const user = current?.user as AccountUser | undefined;
  if (!session.ok || !user?.email) return null;
  return user;
}

/** A signed-in call to /api/account/*, which the storefront proxies to the API. */
export async function accountFetch<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init?.method ?? "GET",
      credentials: "include",
      headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new Error("Can't reach the API. Is it running?");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(apiErrorMessage(data, res.status));
  return data as T;
}
