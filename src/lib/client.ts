"use client";
/** Browser-side fetch helpers. A 401 from any API means the session ended: the auth gate listens for it. */
export const UNAUTHORIZED_EVENT = "fairshot:unauthorized";

async function handle<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({ error: res.status === 413 ? "That file is too large." : `Request failed (HTTP ${res.status}).` }));
  if (res.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (!res.ok || data.error) {
    const err = new Error(data.error ?? `HTTP ${res.status}`) as Error & { fields?: Record<string, string>; status?: number };
    err.fields = data.fields;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

function wrapNetwork(e: unknown): never {
  if ((e as Error).message === "Failed to fetch") throw new Error("Couldn't reach the FairShot server. Check your connection and try again.");
  throw e;
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown; form?: FormData }): Promise<T> {
  try {
    const res = await fetch(url, {
      method: init?.method ?? (init?.body !== undefined || init?.form ? "POST" : "GET"),
      headers: init?.form ? undefined : init?.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init?.form ?? (init?.body !== undefined ? JSON.stringify(init.body) : undefined),
    });
    return await handle<T>(res);
  } catch (e) {
    return wrapNetwork(e);
  }
}

export type User = { id: string; firstName: string; lastName: string; mobile: string; email: string; createdAt: string; updatedAt: string };
export type SavedResumeMeta = { id: string; filename: string; source: string; savedAt: string; chars: number; profile: { name: string; headline: string; skills: string[]; years: number | null } };
export type Application = { id: string; jobId: number; title: string; company: string; fit: number | null; note: string; appliedAt: string };

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
