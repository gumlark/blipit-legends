import type { QualityLevel, TimeOfDay } from "@blipit/scene3d/renderer/types";
import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { sendEvent } from "@shared/utils/analytics";

import type { AnnouncerChoice, BroadcastSettings, CameraChoice, QualityChoice, RenderScale } from "../components/settings"; // prettier-ignore
import type { GameView } from "../components/ViewSwitcher/index";

export type Renderer = "webgl" | "webgpu";
export type RecoveryReason = "startup" | "timeout" | "device_lost" | "frame";
export type FailureReason = "download" | "old_version" | "graphics_lost" | "never_came" | "crash";
/**
 * `missing` when the site doesn't have the file, `server` for any other refusal, `offline` without a
 * network, `connection` when the browser says no more than that it didn't arrive. For a picture that
 * never came: what was still going on.
 */
export type FailureCause =
  | "missing"
  | "server"
  | "offline"
  | "connection"
  | "downloading"
  | "drawing";
/** What was being drawn when it went wrong. */
export type PictureReport = {
  quality: QualityLevel;
  /** Percent, as chosen. */
  resolution: number;
  /** Percent of the loading bar. */
  loaded: number;
  stage: "loading" | "playing";
};
export type DownloadStep = "started" | "finished" | "failed" | "stopped";

/** What the viewer can choose, by the names used in the reports. */
export interface ViewerChoices {
  camera: CameraChoice;
  pace: Pacing;
  picture: QualityChoice;
  announcers: AnnouncerChoice;
  captions: "on" | "off";
  full_screen: "on" | "off";
  pop_out: "on" | "off";
  /** Percent of the preset. */
  resolution: RenderScale;
  motion: BroadcastSettings["motion"];
  sound: "on" | "off";
  manager: "on" | "off";
}

/**
 * Every event 3D Broadcast reports. To add one, add it here with exact values, never `string`,
 * so that nothing personal can be passed, and list it in docs/broadcast/analytics.md.
 */
export type BroadcastEvents = {
  /** Someone switched between Classic and 3D, before or during a game. */
  game_view_chosen: { view: GameView; place: "setup" | "game" };
  /** This device cannot show 3D at all. At most once per page load. */
  broadcast_unsupported: Record<never, never>;
  /** A choice, a working picture, or the reason for returning to WebGL 2. */
  broadcast_renderer:
    | { action: "selected" | "ready"; renderer: Renderer }
    | { action: "fallback"; renderer: "webgpu"; reason: RecoveryReason };
  /** 3D started loading. */
  broadcast_opened: Record<never, never>;
  /** The picture appeared. */
  broadcast_ready: Omit<ViewerChoices, "full_screen" | "pop_out"> & {
    /** `first` when 3D was opened, `again` after a change that rebuilds the park. */
    load: "first" | "again";
    load_seconds: number;
    quality: QualityLevel;
    /** Set by the game, not a choice made in 3D. */
    time_of_day: TimeOfDay;
  };
  /** Without a picture when even its code did not arrive. */
  broadcast_failed: { reason: FailureReason; cause?: FailureCause } & Partial<PictureReport>;
  /** Sent when 3D is next opened: last time the page ended in front of the viewer, unannounced. */
  broadcast_page_died: PictureReport & { lasted: boolean };
  /** The page was closed or put away before the picture appeared. At most once per visit. */
  broadcast_left_loading: { seconds: number } & Partial<PictureReport>;
  /** How smoothly it ran since the previous report, measured only while it could be seen. */
  broadcast_performance: {
    /** Only Exhibition TV offers both renderers. */
    view: "exhibition_tv" | "league_tv" | "seat" | "eyes";
    renderer: Renderer;
    quality: QualityLevel;
    /** Time the picture was on screen and running, the pop-out window included. */
    watch_seconds: number;
    /** This and the next two are missing while the pop-out window is open. */
    fps?: number;
    /** Share of frames that took longer than 1/25 second. */
    slow_percent?: number;
    /** Times the picture stood still for 0.2 seconds or more. */
    freezes?: number;
    /** Pixels drawn per page pixel, times 100. Automatic quality lowers it on slow devices. */
    sharpness: number;
  };
  /** The game stopped although nobody paused it and no decision was waiting. */
  broadcast_stuck: { waiting_for: "game" | "picture"; stage: "between_innings" | "mid_inning" };
  broadcast_choice: { setting: keyof ViewerChoices; choice: ViewerChoices[keyof ViewerChoices] };
  /** Settings or the camera menu was closed again, with something in it changed or not. */
  broadcast_panel: { panel: "settings" | "camera" | "menu"; changed: "yes" | "no" };
  /** The viewer skipped a play or asked to see it again. */
  broadcast_moment: { moment: "skip" | "replay"; play: PlayName };
  broadcast_download: { item: "voices" | "offline_3d"; step: DownloadStep };
  /** This device's announcer voices were given up in this game: too slow, or an error. */
  broadcast_voices_failed: { reason: "slow" | "broken" };
  /** A game was watched to its end in 3D. */
  broadcast_game_finished: Pick<ViewerChoices, "pace" | "manager">;
  /** 3D was left, or given up on while loading. Not sent when the browser closes the page first. */
  broadcast_closed: { visit_seconds: number; finished: "yes" | "no" };
};

type PitchEvent = Extract<PlayEvent, { kind: "pitch" }>;
export type PlayName =
  | Exclude<PlayEvent["kind"], "pitch">
  | NonNullable<PitchEvent["result"]>
  | PitchEvent["outcome"];

export const playName = (event: PlayEvent): PlayName =>
  event.kind === "pitch" ? (event.result ?? event.outcome) : event.kind;

/** Reports something that happened. Safe anywhere, the drawing loop included. */
export const track = <Name extends keyof BroadcastEvents>(
  name: Name,
  ...[params]: keyof BroadcastEvents[Name] extends never ? [] : [BroadcastEvents[Name]]
): void => sendEvent(name, params);

/** The step a download just took, if it is worth reporting. */
export const downloadStep = (before: string, after: string): DownloadStep | null => {
  const busy = (status: string) => status === "saving" || status === "downloading";
  if (!busy(before)) {
    if (busy(after)) return "started";
    // The very first request can fail, before there is anything to call a download.
    return after === "failed" && before !== "failed" ? "failed" : null;
  }
  if (busy(after)) return null;
  if (after === "failed") return "failed";
  return after === "saved" || after === "ready" ? "finished" : "stopped";
};
