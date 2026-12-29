import type { Reporter, VisitEvent } from "@shared/utils/analytics";
import { Blob as NodeBlob } from "node:buffer";
import { gunzipSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";

// Load the installed SDK only after substituting every browser transport.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("uses one SDK for templated visits, exits, errors, recording and numeric Web Vitals", async () => {
  // Use a synthetic proxy and project for every request.
  const server = "https://proxy.test";
  const beacon = vi.fn((_url: string, _body: Blob) => true);
  const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
  // In vmForks, happy-dom stringifies the SDK's cross-realm ArrayBuffer as
  // "[object ArrayBuffer]". Node's Blob preserves the actual compressed bytes.
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("XMLHttpRequest", undefined);
  vi.stubGlobal("navigator", {
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/143.0",
    language: "en",
    sendBeacon: beacon,
  });
  const { connect, startRecording } = await import("./client");
  const { default: sdk } = await import("posthog-js/dist/module.slim.no-external");
  const id = "01a29f87-3900-7c18-a214-dc5db859a1be";
  let deliver: (event: VisitEvent) => void;
  let online = true;
  const report = Object.assign(
    (event: string, _params: object, path: string) => {
      deliver({
        event,
        distinct_id: id,
        properties: {
          $pathname: path,
          $current_url: "https://blipit.net" + path,
          $session_id: id,
          app: "legends",
          returning: true,
          $process_person_profile: false,
          $geoip_disable: true,
        },
      });
    },
    {
      answer: "no",
      environment: "production",
      visit: id,
      tabId: id,
      project: { token: "phc_test", server },
      follow: vi.fn(),
      canSend: (): boolean => online && report.answer !== "off",
      attach: (capture: typeof deliver) => {
        deliver = capture;
      },
    },
  ) as unknown as Reporter;
  const path = "/teams/:teamId/edit";
  const send = (event: string, route = path) => report(event, {}, route);
  const transition = (type: string, persisted = false) =>
    window.dispatchEvent(Object.assign(new Event(type), { persisted }));
  connect(report);
  send("$pageview");
  expect(sdk.config.disable_session_recording).toBe(true);
  expect(await startRecording(report)).toBe(false);
  send("$exception");
  document.dispatchEvent(new Event("visibilitychange"));
  send("$pageview", "/game");
  transition("pagehide", true);
  transition("pagehide");
  expect(beacon).toHaveBeenCalledTimes(5);
  const events = await Promise.all(
    beacon.mock.calls.map(async ([url, body]) => {
      expect(new URL(url).origin).toBe(server);
      const bytes = Buffer.from(await body.arrayBuffer());
      const text = bytes[0] === 0x1f ? gunzipSync(bytes).toString() : bytes.toString();
      const encoded = text.startsWith("data=") ? new URLSearchParams(text).get("data")! : text;
      const json = /^[[{]/.test(text) ? text : Buffer.from(encoded, "base64").toString();
      const parsed = JSON.parse(json);
      const batch = Array.isArray(parsed) ? parsed : (parsed.batch ?? [parsed]);
      expect(batch).toHaveLength(1);
      return batch[0];
    }),
  );
  expect(events.map((e) => [e.event, e.properties.$pathname])).toEqual([
    ["$pageview", path],
    ["$exception", path],
    ["$pageleave", path],
    ["$pageview", "/game"],
    ["$pageleave", "/game"],
  ]);
  expect(events[0].properties.$pageview_id).toBeTruthy();
  expect(events[2].properties.$prev_pageview_id).toBe(events[0].properties.$pageview_id);
  expect(events[2].properties.$prev_pageview_pathname).toBe(path);
  for (const event of events) {
    expect(event.properties).toMatchObject({
      $lib: "web",
      $lib_custom_api_host: server,
      $session_id: id,
      distinct_id: id,
      returning: true,
      $geoip_disable: true,
      $process_person_profile: false,
    });
    expect(event.properties).not.toHaveProperty("$device_id");
    expect(event.properties).not.toHaveProperty("$referrer");
    expect(event).not.toHaveProperty("$set");
  }
  const filter = sdk.config.before_send as (item: object) => VisitEvent | null;
  const metric = {
    event: "$web_vitals",
    properties: {
      $web_vitals_LCP_value: 28,
      $web_vitals_CLS_value: 0,
      $web_vitals_INP_value: 39,
      $web_vitals_LCP_event: { target: "secret" },
      $current_url: "secret",
      $title: "secret",
    },
  };
  expect(filter(metric)?.properties).toMatchObject({
    $pathname: path,
    $web_vitals_LCP_value: 28,
    $web_vitals_CLS_value: 0,
    $web_vitals_INP_value: 39,
  });
  expect(JSON.stringify(filter(metric))).not.toContain("secret");
  expect(filter({ event: "$snapshot", properties: {} })).toBeNull();
  expect(filter({ event: "$autocapture", properties: {} })).toBeNull();
  online = false;
  expect(filter(metric)).toBeNull();
  send("game_started");
  online = true;
  send("$pageview", "/help/");
  transition("pagehide", true);
  transition("pageshow", true);
  expect(beacon).toHaveBeenCalledTimes(8);
  report.answer = "yes";
  expect(await startRecording(report)).toBe(true);
  expect(sdk.config.disable_session_recording).toBe(false);
  expect(beacon).toHaveBeenCalledTimes(8);
  report.answer = "off";
  report.onForget!();
  send("game_started");
  transition("pagehide");
  expect(beacon).toHaveBeenCalledTimes(8);
  report.answer = "no";
  expect(filter(metric)).toBeNull();
});
