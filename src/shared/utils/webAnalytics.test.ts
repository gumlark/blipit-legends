import { inject, pageview } from "@vercel/analytics";
import { afterEach, expect, it, vi } from "vitest";

import type { Reporter } from "./analytics";
import { startWebAnalytics } from "./webAnalytics";

vi.mock("@vercel/analytics", () => ({ inject: vi.fn(), pageview: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  delete window.webAnalyticsBeforeSend;
  delete window.blipitReport;
});

it("doesn't load Vercel without both the privacy decision and the URL filter", () => {
  startWebAnalytics();
  window.blipitReport = Object.assign(vi.fn(), { canSend: () => true }) as unknown as Reporter;
  startWebAnalytics();
  window.webAnalyticsBeforeSend = () => null;
  window.blipitReport.isTest = true;
  startWebAnalytics();
  window.blipitReport.isTest = false;
  window.blipitReport.canSend = () => false;
  startWebAnalytics("/help/saves/");
  delete window.blipitReport;
  startWebAnalytics();
  expect(inject).not.toHaveBeenCalled();
  expect(pageview).not.toHaveBeenCalled();
});

it("uses the filter on both sites and the published topic on help", () => {
  window.blipitReport = Object.assign(vi.fn(), { canSend: () => true }) as unknown as Reporter;
  const beforeSend = () => null;
  window.webAnalyticsBeforeSend = beforeSend;
  startWebAnalytics();
  expect(inject).toHaveBeenCalledWith({ beforeSend, framework: "react", disableAutoTrack: false });
  expect(pageview).not.toHaveBeenCalled();
  startWebAnalytics("/help/saves/");
  expect(inject).toHaveBeenCalledWith({ beforeSend, framework: "astro", disableAutoTrack: true });
  expect(pageview).toHaveBeenCalledWith({ path: "/help/saves/", route: "/help/saves/" });
});
