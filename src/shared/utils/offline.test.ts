import type { Reporter } from "@blipit/analytics";
import { afterEach, expect, it, vi } from "vitest";

import { connectOffline } from "./offline";
const queue = vi.hoisted(() => ({
  track: vi.fn(),
  flush: vi.fn(async () => {}),
  forget: vi.fn(async () => {}),
  close: vi.fn(),
}));
vi.mock("@gumlark/blipit-core/offline", () => ({ createOfflineQueue: vi.fn(() => queue) }));
import { createOfflineQueue } from "@gumlark/blipit-core/offline";
const reporter = () =>
  Object.assign(vi.fn(), {
    environment: "production",
    project: { token: "synthetic" },
    offlineGrant: vi.fn(),
  }) as unknown as Reporter;
afterEach(() => {
  delete window.blipitReport;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("keeps storage off before permission and ignores tests, previews and missing permission providers", () => {
  const r = reporter();
  window.blipitReport = r;
  const connection = connectOffline(r);
  connection?.track("game_started", { manager: "off", engine: "new", view: "classic" });
  expect(queue.track).not.toHaveBeenCalled();
  connection?.close();
  r.isTest = true;
  connectOffline(r);
  r.isTest = false;
  r.environment = "preview";
  connectOffline(r);
  r.environment = "production";
  delete r.offlineGrant;
  connectOffline(r);
  expect(createOfflineQueue).not.toHaveBeenCalled();
});
it("checks the live owner and releases withdrawal and browser listeners", () => {
  const r = reporter();
  window.blipitReport = r;
  localStorage.setItem("blipit:offlineRevision", "1");
  r.offlineGrant = vi.fn(() => ({
    revision: 1,
    browserId: "test",
    expiresAt: Date.now() + 60000,
    offline: true as const,
    production: true as const,
  }));
  const queueConnection = connectOffline(r);
  const options = vi.mocked(createOfflineQueue).mock.calls[0][0];
  expect(options.grant()?.browserId).toBe("test");
  vi.mocked(r.offlineGrant!).mockClear();
  delete window.blipitReport;
  options.grant();
  expect(r.offlineGrant).not.toHaveBeenCalled();
  r.purgeOffline?.();
  expect(queue.forget).toHaveBeenCalledOnce();
  queueConnection?.close();
  expect(queue.close).toHaveBeenCalledOnce();
  expect(r.purgeOffline).toBeUndefined();
});

it("holds locally permitted events until the same browser receives clearance", () => {
  const r = reporter();
  const id = "019b7530-5d00-7001-8000-000000860553";
  r.canSend = () => false;
  r.offlineGrant = () => ({
    revision: 1,
    browserId: id,
    expiresAt: Date.now() + 60000,
    production: true,
    offline: true,
  });
  window.blipitReport = r;
  localStorage.setItem("blipit:offlineRevision", "1");
  const connection = connectOffline(r);
  const options = vi.mocked(createOfflineQueue).mock.calls[0][0];
  expect(options.grant()?.browserId).toBe(id);
  expect(options.canDeliver?.()).toBe(false);
  r.canSend = () => true;
  r.browserProfileId = () => "wrong";
  expect(options.canDeliver?.()).toBe(false);
  r.browserProfileId = () => id;
  queue.flush.mockClear();
  r.flushOffline?.();
  expect(queue.flush).toHaveBeenCalledOnce();
  expect(options.canDeliver?.()).toBe(true);
  delete window.blipitReport;
  expect(options.canDeliver?.()).toBe(false);
  connection?.close();
  expect(r.flushOffline).toBeUndefined();
});

it("refuses a previous opt-in until the origin confirms deletion", async () => {
  const r = reporter();
  window.blipitReport = r;
  r.offlineGrant = () => ({
    revision: 3,
    browserId: "test",
    expiresAt: Date.now() + 60000,
    offline: true,
    production: true,
  });
  localStorage.setItem("blipit:offlineRevision", "1");
  vi.stubGlobal("navigator", {
    locks: { request: async (_name: string, action: () => Promise<void>) => action() },
  });
  const databases = vi.fn(async () => [{ name: "blipit:offline:legends" }]);
  vi.stubGlobal("indexedDB", { databases });
  const connection = connectOffline(r);
  const options = vi.mocked(createOfflineQueue).mock.calls[0][0];
  await vi.waitFor(() => expect(databases).toHaveBeenCalledOnce());
  expect(options.grant()).toBeUndefined();
  expect(queue.flush).not.toHaveBeenCalled();
  databases.mockResolvedValue([]);
  r.flushOffline?.();
  await vi.waitFor(() => expect(options.grant()?.browserId).toBe("test"));
  expect(localStorage.getItem("blipit:offlineRevision")).toBe("3");
  expect(queue.forget).toHaveBeenCalledTimes(2);
  connection?.close();
});
