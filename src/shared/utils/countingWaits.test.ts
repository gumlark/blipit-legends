import { afterEach, expect, it, vi } from "vitest";

import { connectAnalytics } from "./analytics";
import { beforeCounting } from "./oldAddressTold";

const connect = vi.hoisted(() => vi.fn());
vi.mock("@feat/recording/client", () => ({ connect }));
vi.mock("@feat/recording/recording", () => ({ followAnswer: vi.fn() }));
vi.mock("./oldAddressTold", () => ({ beforeCounting: vi.fn() }));

const reporter = () => {
  const report = Object.assign(vi.fn(), { attach: vi.fn(), readAnswer: vi.fn() });
  window.blipitReport = report as unknown as NonNullable<Window["blipitReport"]>;
  return window.blipitReport;
};
const settle = () => vi.waitFor(() => Promise.resolve());

afterEach(() => {
  delete window.blipitReport;
  vi.clearAllMocks();
});

it("starts no client, so sends nothing, until the old address has answered", async () => {
  let answer!: (answered: boolean) => void;
  vi.mocked(beforeCounting).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const report = reporter();
  connectAnalytics();
  await settle();
  expect(report.held).toBe(true);
  expect(connect).not.toHaveBeenCalled();

  answer(true);
  await vi.waitFor(() => expect(connect).toHaveBeenCalledWith(report));
  expect(report.readAnswer).toHaveBeenCalled();
  expect(report.held).toBe(false);
});

it("never starts it on a visit without an answer", async () => {
  vi.mocked(beforeCounting).mockReturnValue(Promise.resolve(false));
  const report = reporter();
  connectAnalytics();
  await new Promise((later) => setTimeout(later, 50));
  expect(connect).not.toHaveBeenCalled();
  expect(report.held).toBe(true);
});
