// @vitest-environment jsdom
// The SDK detector reads a native MutationObserver through an empty iframe.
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
  const fetch = vi.fn(async (_url: string) => new Response("{}", { status: 200 }));
  // In vmForks, the DOM can stringify the SDK's cross-realm ArrayBuffer as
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
        distinct_id: report.tabId,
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
  expect(sdk.config.person_profiles).toBe("never");
  expect(sdk.config.persistence).toBe("memory");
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
    for (const key of ["$set", "$set_once", "$anon_distinct_id", "$alias"]) {
      expect(event).not.toHaveProperty(key);
      expect(event.properties).not.toHaveProperty(key);
    }
  }
  const filter = sdk.config.before_send as (item: object) => VisitEvent | null;
  const metric = {
    event: "$web_vitals",
    properties: {
      $web_vitals_LCP_value: 28,
      $web_vitals_CLS_value: 0,
      $web_vitals_INP_value: 39,
      $web_vitals_LCP_event: { attribution: { target: "#blipit-home>img.secret", url: "secret" } },
      $web_vitals_INP_event: {
        attribution: { interactionTarget: "#blipit-shortcuts>button.secret" },
      },
      $web_vitals_CLS_event: { attribution: { largestShiftTarget: "#blipit-teams-secret" } },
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
  expect(filter(metric)?.properties).toMatchObject({
    lcp_component: "blipit-home",
    inp_component: "blipit-shortcuts",
  });
  expect(filter(metric)?.properties).not.toHaveProperty("cls_component");
  expect(JSON.stringify(filter(metric))).not.toContain("secret");
  const deadClick = (id: string) =>
    filter({
      event: "$dead_click",
      properties: {
        $elements: [{ $el_text: "secret" }, { "attr__data-testid": id, attr__title: "secret" }],
        $elements_chain: "secret",
        $current_url: "secret",
      },
    });
  // The current page is hidden. A late click cannot belong to the next page.
  expect(deadClick("home-leagues-button")).toBeNull();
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
  const named = deadClick("home-leagues-button");
  expect(named?.properties.control).toBe("home-leagues-button");
  expect(JSON.stringify(named)).not.toContain("secret");
  expect(deadClick("home-leagues-button-secret")).toBeNull();
  expect(deadClick("header-home")?.properties.control).toBe("header-home");
  expect(deadClick("header-home-secret")).toBeNull();
  expect(deadClick("manage-teams-back-button")).toBeNull();
  expect(deadClick("new-game-back-home-button")).toBeNull();
  expect(deadClick("team-name-input")).toBeNull();
  const browserId = "01a29f87-3900-7c18-a214-dc5db859a1bf";
  Object.assign(report, { answer: "yes", tabId: browserId, browserProfileId: () => browserId });
  expect(await startRecording(report)).toBe(true);
  expect(sdk.config.disable_session_recording).toBe(false);
  expect(beacon).toHaveBeenCalledTimes(8);
  expect(sdk.get_distinct_id()).toBe(browserId);
  expect(sdk.config.person_profiles).toBe("always");
  // A rejected beacon falls back to fetch. Neither a failure before opt-out nor
  // one still in flight at opt-out should be retried when the page closes.
  const late = Promise.withResolvers<Response>();
  fetch.mockClear();
  fetch
    .mockResolvedValueOnce(new Response("{}", { status: 503 }))
    .mockReturnValueOnce(late.promise);
  beacon.mockReturnValue(false);
  send("game_started");
  await new Promise((resolve) => setTimeout(resolve, 0));
  send("game_started");
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url] of fetch.mock.calls) expect(new URL(url).origin).toBe(server);
  report.answer = "off";
  report.onForget!();
  expect(sdk.config.person_profiles).toBe("never");
  expect(sdk.get_distinct_id()).not.toBe(browserId);
  late.resolve(new Response("{}", { status: 503 }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(deadClick("home-leagues-button")).toBeNull();
  send("game_started");
  transition("pagehide");
  expect(beacon).toHaveBeenCalledTimes(10);
  expect(fetch).toHaveBeenCalledTimes(2);
  report.answer = "no";
  expect(filter(metric)).toBeNull();
});
