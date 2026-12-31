import type { Reporter } from "@blipit/analytics";
import { afterEach, expect, it, vi } from "vitest";

import { connectOffline } from "./offline";
const queue = vi.hoisted(() => ({ track: vi.fn(), forget: vi.fn(async () => {}), close: vi.fn() }));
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
