import { afterEach, expect, it, vi } from "vitest";

import { clearance } from "./clearance";
import type { Reporter } from "./types";
const id = "019b7530-5d00-7001-8000-000000860553";
const day = 86400000;
const at = Math.floor(Date.now() / day) * day;
const fixture = async () => {
  const store = new Map<string, string>();
  const listeners = new Map<string, () => void>();
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const binding = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  const nav = { onLine: false };
  const post = vi.fn(async (url: string, _options: RequestInit) =>
    url.endsWith("withdraw")
      ? new Response(null, { status: 204 })
      : Response.json({ binding, checkedAt: Date.now(), expiresAt: at + 365 * day }),
  );
  const report = {
    answer: "yes",
    setAnswer: (answer: string) => {
      report.answer = answer;
    },
    onProfileChange: vi.fn(),
  };
  const win = {
    navigator: nav,
    crypto,
    fetch: post,
    localStorage: {
      getItem: (k: string) => store.get(k),
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    document: {
      get cookie() {
        return (
          "blipit_player=" +
          encodeURIComponent(JSON.stringify({ a: report.answer, at })) +
          "; blipit_id=" +
          id
        );
      },
    },
    addEventListener: (k: string, fn: () => void) => listeners.set(k, fn),
    clearTimeout: vi.fn(),
    setTimeout: vi.fn(),
  } as unknown as Window;
  const allowed = clearance(win, report as unknown as Reporter, () => nav.onLine);
  return {
    allowed,
    nav,
    report,
    post,
    store,
    online: () => {
      nav.onLine = true;
      listeners.get("online")?.();
    },
  };
};
afterEach(() => vi.restoreAllMocks());
it("starts offline without fetching and requires a fresh matching receipt on reconnect", async () => {
  const f = await fixture();
  expect(f.allowed()).toBe(false);
  expect(f.post).not.toHaveBeenCalled();
  f.online();
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  expect(f.post.mock.calls[0][1]).toMatchObject({
    credentials: "include",
    redirect: "error",
    cache: "no-store",
  });
  f.nav.onLine = false;
  f.report.setAnswer("no");
  expect(f.allowed()).toBe(false);
  expect([...f.store.values()]).toEqual(["1"]);
  f.online();
  await vi.waitFor(() => expect(f.store.size).toBe(0));
  expect(f.post.mock.calls[1][0]).toMatch(/withdraw$/);
});
it("blocks profile sends on unavailable cleanup or wrong ID", async () => {
  const f = await fixture();
  f.post.mockRejectedValueOnce(Error("offline"));
  f.online();
  await Promise.resolve();
  await Promise.resolve();
  expect(f.allowed()).toBe(false);
  f.post.mockResolvedValueOnce(
    Response.json({ binding: "different", checkedAt: Date.now(), expiresAt: at + 365 * day }),
  );
  f.online();
  await vi.waitFor(() => expect(f.post).toHaveBeenCalledTimes(2));
  expect(f.allowed()).toBe(false);
});
