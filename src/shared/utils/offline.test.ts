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
  vi.clearAllMocks();
});
it("keeps the rollout off and ignores tests, previews and missing permission providers", () => {
  const r = reporter();
  expect(connectOffline(r)).toBeUndefined();
  r.isTest = true;
  connectOffline(r, true);
  r.isTest = false;
  r.environment = "preview";
  connectOffline(r, true);
  r.environment = "production";
  delete r.offlineGrant;
  connectOffline(r, true);
  expect(createOfflineQueue).not.toHaveBeenCalled();
});
it("checks the live owner and releases withdrawal and browser listeners", () => {
  const r = reporter();
  window.blipitReport = r;
  const queueConnection = connectOffline(r, true);
  const options = vi.mocked(createOfflineQueue).mock.calls[0][0];
  options.grant();
  delete window.blipitReport;
  options.grant();
  expect(r.offlineGrant).toHaveBeenCalledTimes(1);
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
    browserId: id,
    expiresAt: Date.now() + 60000,
    production: true,
    offline: true,
  });
  window.blipitReport = r;
  const connection = connectOffline(r, true);
  const options = vi.mocked(createOfflineQueue).mock.calls[0][0];
  expect(options.grant()?.browserId).toBe(id);
  expect(options.canDeliver?.()).toBe(false);
  r.canSend = () => true;
  r.browserProfileId = () => "wrong";
  expect(options.canDeliver?.()).toBe(false);
  r.browserProfileId = () => id;
  r.flushOffline?.();
  expect(queue.flush).toHaveBeenCalledOnce();
  expect(options.canDeliver?.()).toBe(true);
  delete window.blipitReport;
  expect(options.canDeliver?.()).toBe(false);
  connection?.close();
  expect(r.flushOffline).toBeUndefined();
});
