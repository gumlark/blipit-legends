import "posthog-js/dist/web-vitals";

import { openRoute, type Reporter, type VisitEvent } from "@shared/utils/analytics";
import { AnalyticsExtensions, SessionReplayExtensions } from "posthog-js/dist/extension-bundles";
import posthog from "posthog-js/dist/module.slim.no-external";

import { maskAttribute, maskText } from "./masking";

const page = (): string => `${window.location.origin}${openRoute()}`;
const permitted = (report: Reporter) => report.answer !== "off" && report.canSend?.() !== false;
const canRecord = (report: Reporter) =>
  permitted(report) &&
  report.answer === "yes" &&
  !report.isTest &&
  report.environment === "production";

// One SDK and one active document. Only the synchronous capture below can supply event details.
// Never forward the SDK's address bar, referrer, title, device id or person updates.
let recordingRequested = false;
let sending: VisitEvent | undefined;
let firstView: VisitEvent | undefined;
let currentView: VisitEvent | undefined;

const clearViews = () => {
  firstView = currentView = undefined;
};

// PostHog reads the prior pathname from location, which can include real IDs.
// Only the paired exit may refer to a previous view, even after a privacy reset.
const pageProperties = (event: string, properties: Record<string, unknown>, source: VisitEvent) => {
  if (event === "$pageview") return { $pageview_id: properties.$pageview_id };
  if (event !== "$pageleave") return {};
  const values: Record<string, number> = {};
  for (const key of [
    "$prev_pageview_duration",
    "$prev_pageview_max_scroll_percentage",
    "$prev_pageview_max_content_percentage",
  ]) {
    const value = properties[key];
    if (typeof value === "number" && Number.isFinite(value)) values[key] = value;
  }
  return {
    ...values,
    $prev_pageview_id: properties.$prev_pageview_id,
    $prev_pageview_pathname: source.properties.$pathname,
  };
};

const vitals = (properties: Record<string, unknown>) => {
  const values: Record<string, number> = {};
  for (const metric of ["FCP", "LCP", "CLS", "INP"]) {
    const key = `$web_vitals_${metric}_value`;
    const value = properties[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) values[key] = value;
  }
  return Object.keys(values).length ? values : null;
};

/** Recording can arrive before the first game event, or be enabled later. */
export const ensureClient = (report: Reporter, record = false): boolean => {
  if (!permitted(report) || (record && !canRecord(report))) return false;
  if (record) recordingRequested = true;
  const sessionID = report.visit;
  const bootstrap = { distinctID: report.tabId, sessionID };
  if (posthog.__loaded) {
    if (posthog.get_distinct_id() !== report.tabId)
      posthog.reset({ resetDeviceID: true, bootstrap });
    if (record) posthog.startSessionRecording();
    return true;
  }

  clearViews();
  posthog.init(report.project.token, {
    defaults: "2026-08-30",
    api_host: report.project.server,
    ui_host: "https://us.posthog.com",
    bootstrap,
    persistence: "memory",
    person_profiles: "never",
    ip: false,
    respect_dnt: true,
    opt_out_useragent_filter: report.isTest === true,
    disable_capture_url_hashes: true,
    get_current_url: page,
    remote_config_refresh_interval_ms: 0,
    save_referrer: false,
    save_campaign_params: false,
    cross_subdomain_cookie: false,
    request_batching: false,
    autocapture: false,
    capture_exceptions: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    disable_surveys: true,
    // The router only reports settled, public route templates. We pair exits below.
    capture_pageview: false,
    capture_pageleave: false,
    capture_performance: { web_vitals: true, web_vitals_attribution: false, network_timing: false },
    __extensionClasses: {
      ...SessionReplayExtensions,
      webVitalsAutocapture: AnalyticsExtensions.webVitalsAutocapture,
    },
    disable_external_dependency_loading: true,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    disable_session_recording: !record,
    enable_recording_console_log: false,
    before_send: (event) => {
      if (!event || !permitted(report)) return null;
      if (event.event === "$snapshot") {
        if (!recordingRequested || !canRecord(report)) return null;
        event.properties.$current_url = page();
        return event;
      }
      const metrics = event.event === "$web_vitals" ? vitals(event.properties) : null;
      const source = metrics ? firstView : sending;
      if (!source || source.distinct_id !== report.tabId) return null;
      if (!metrics && event.event !== source.event) return null;
      const { $lib, $lib_version, $lib_custom_api_host } = event.properties;
      return {
        uuid: event.uuid,
        event: event.event,
        timestamp: event.timestamp,
        properties: {
          ...source.properties,
          ...metrics,
          ...pageProperties(event.event, event.properties, source),
          token: report.project.token,
          distinct_id: source.distinct_id,
          $lib,
          $lib_version,
          $lib_custom_api_host,
        },
      };
    },
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "*",
      maskTextFn: maskText,
      maskAttributeFn: maskAttribute,
      maskCapturedNetworkRequestFn: (request) => ({ ...request, name: page() }),
      captureCanvas: { recordCanvas: false },
      recordHeaders: false,
      recordBody: false,
      captureJsonLd: false,
    },
  });
  report.onTabRollover = (next) => {
    clearViews();
    if (!posthog.__loaded || !recordingRequested || !canRecord(report)) return;
    posthog.reset({ resetDeviceID: true, bootstrap: { distinctID: next, sessionID: next } });
  };
  posthog.onSessionId((next) => {
    if (recordingRequested && canRecord(report)) report.follow(next);
  });
  return true;
};

export const stopRecording = (): void => {
  recordingRequested = false;
  if (!posthog.__loaded) return;
  posthog.stopSessionRecording();
  posthog.reset(true);
};

const capture = (item: VisitEvent) => {
  sending = item;
  try {
    return posthog.capture(
      item.event,
      { ...item.properties },
      {
        transport: "sendBeacon",
        send_instantly: true,
      },
    );
  } catch {
    // A blocked SDK must not turn a page exit into a reported application error.
    return undefined;
  } finally {
    sending = undefined;
  }
};

export const connect = (report: Reporter): void => {
  const forget = report.onForget;
  let restoredPath: string | undefined;
  report.onForget = () => {
    forget?.();
    clearViews();
    restoredPath = undefined;
  };
  const leave = () => {
    const view = currentView;
    currentView = undefined;
    if (!view || !permitted(report)) return;
    // Reading visit rolls the tab at 24 hours. A shorter replay session can rotate
    // in the meantime, but the exit belongs to the visit that opened this view.
    void report.visit;
    if (view.distinct_id !== report.tabId) return;
    capture({ ...view, event: "$pageleave" });
  };
  window.addEventListener("pagehide", (event) => {
    restoredPath = event.persisted ? currentView?.properties.$pathname : undefined;
    leave();
  });
  window.addEventListener("pageshow", (event) => {
    const path = restoredPath;
    restoredPath = undefined;
    if (event.persisted && path) report("$pageview", {}, path);
  });
  report.attach?.((item) => {
    if (!ensureClient(report)) return;
    if (item.event === "$pageview") {
      leave();
      if (capture(item)) {
        firstView ??= item;
        currentView = item;
      }
    } else capture(item);
  });
};
