import { afterEach, expect, it, vi } from "vitest";

import { clearance } from "./clearance";
import type { Reporter } from "./types";
const id = "019b7530-5d00-7001-8000-000000860553";
const day = 86400000;
const at = Math.floor(Date.now() / day) * day;
const fixture = async (initial = "yes") => {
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
  const report = Object.assign(vi.fn(), {
    visit: "initial",
    readAnswer: vi.fn(),
    answer: initial as string | undefined,
    setAnswer: (answer: string) => {
      report.answer = answer;
    },
    onProfileChange: vi.fn(),
    flushOffline: vi.fn(),
    purgeOffline: vi.fn(),
  });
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
    page: (path: string) => (report as unknown as Reporter).waitForPage?.(path),
    offline: () => {
      nav.onLine = false;
      listeners.get("offline")?.();
    },
    storage: (key: string) =>
      (listeners.get("storage") as unknown as (e: { key: string }) => void)({ key }),
    focus: () => listeners.get("focus")?.(),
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

it("confirms the new receipt before delivering only the current online page", async () => {
  const f = await fixture();
  f.post.mockResolvedValueOnce(new Response(null, { status: 202 }));
  f.online();
  f.page("/teams");
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  expect(f.post).toHaveBeenCalledTimes(2);
  expect(f.report).toHaveBeenCalledExactlyOnceWith("$pageview", {}, "/teams");
  f.offline();
  expect(f.allowed()).toBe(false);
  f.online();
  f.page("/stats");
  f.report.visit = "another";
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  expect(f.report).toHaveBeenCalledTimes(1);
});
it("withdraws while admission is in flight and never replays that view", async () => {
  const f = await fixture();
  f.online();
  f.page("/");
  f.report.setAnswer("off");
  await vi.waitFor(() => expect(f.post).toHaveBeenCalledTimes(2));
  expect(f.post.mock.calls[1][0]).toMatch(/withdraw$/);
  expect(f.allowed()).toBe(false);
  expect(f.report).not.toHaveBeenCalled();
  expect(f.store.size).toBe(0);
  f.focus();
  expect(f.post).toHaveBeenCalledTimes(2);
});
it("loses clearance on service rejection and drops views during a disconnect", async () => {
  const f = await fixture();
  f.online();
  f.page("/");
  f.offline();
  await Promise.resolve();
  expect(f.allowed()).toBe(false);
  f.online();
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  expect(f.report).not.toHaveBeenCalled();
  f.post.mockResolvedValueOnce(new Response(null, { status: 403 }));
  f.focus();
  await vi.waitFor(() => expect(f.allowed()).toBe(false));
});
it("retains a failed withdrawal until the next successful attempt", async () => {
  const f = await fixture();
  f.online();
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  f.post.mockResolvedValueOnce(new Response(null, { status: 503 }));
  f.report.setAnswer("no");
  await Promise.resolve();
  expect(f.store.size).toBe(1);
  f.focus();
  await vi.waitFor(() => expect(f.store.size).toBe(0));
  expect(f.allowed()).toBe(false);
});

it("revokes an existing lease immediately on an invalid renewal", async () => {
  const f = await fixture();
  f.online();
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
  f.post.mockResolvedValueOnce(
    Response.json({ binding: "wrong", expiresAt: at + 365 * day, checkedAt: Date.now() }),
  );
  f.focus();
  await vi.waitFor(() => expect(f.allowed()).toBe(false));
  expect(f.report.onProfileChange).toHaveBeenCalledTimes(2);
});
it("a surviving tab delivers another tab's offline withdrawal on reconnect", async () => {
  const f = await fixture();
  f.report.answer = "off";
  f.store.set("blipit:profileWithdrawal", "1");
  f.storage("blipit:profileWithdrawal");
  expect(f.post).not.toHaveBeenCalled();
  f.online();
  await vi.waitFor(() => expect(f.store.size).toBe(0));
  expect(f.post.mock.calls[0][0]).toMatch(/withdraw$/);
});
it("reads another tab's OK before asking for clearance", async () => {
  const f = await fixture("no");
  f.online();
  expect(f.post).not.toHaveBeenCalled();
  f.report.readAnswer.mockImplementationOnce(() => {
    f.report.answer = "yes";
  });
  f.storage("blipit:recordingAnswer");
  await vi.waitFor(() => expect(f.allowed()).toBe(true));
});

it("waits through a transient failure, drains on approval and purges on rejection", async () => {
  const f = await fixture();
  f.post.mockResolvedValueOnce(new Response(null, { status: 503 }));
  f.online();
  await Promise.resolve();
  expect(f.report.flushOffline).not.toHaveBeenCalled();
  expect(f.report.purgeOffline).not.toHaveBeenCalled();
  f.focus();
  await vi.waitFor(() => expect(f.report.flushOffline).toHaveBeenCalledOnce());
  f.post.mockResolvedValueOnce(new Response(null, { status: 403 }));
  f.focus();
  await vi.waitFor(() => expect(f.report.purgeOffline).toHaveBeenCalledOnce());
  expect(f.allowed()).toBe(false);
});

it.each(["no", "off"])(
  "remembers a shared %s even when the other origin closed offline",
  async (answer) => {
    const f = await fixture();
    f.report.readAnswer.mockImplementationOnce(() => {
      f.report.answer = answer;
    });
    f.focus();
    expect(f.store.get("blipit:profileWithdrawal")).toBe("1");
    expect(f.post).not.toHaveBeenCalled();
    f.online();
    await vi.waitFor(() => expect(f.store.size).toBe(0));
    expect(f.post.mock.calls.map(([url]) => url)).toEqual([
      "https://profiles.blipit.net/api/withdraw",
    ]);
    f.focus();
    expect(f.post).toHaveBeenCalledTimes(1);
  },
);
it("also withdraws when the reporter adopted the shared refusal before reconnect", async () => {
  const f = await fixture();
  f.report.answer = "no";
  f.online();
  await vi.waitFor(() => expect(f.post).toHaveBeenCalledTimes(1));
  expect(f.post.mock.calls[0][0]).toMatch(/withdraw$/);
});

it("does not infer a withdrawal when a shared answer is simply absent", async () => {
  const f = await fixture();
  f.report.readAnswer.mockImplementationOnce(() => {
    f.report.answer = undefined;
  });
  f.online();
  expect(f.post).not.toHaveBeenCalled();
  expect(f.store.size).toBe(0);
});
