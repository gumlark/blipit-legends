import * as React from "react";

import type { TimeOfDay } from "@blipit/league";
import type { QualityLevel } from "@blipit/scene3d/renderer/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { sendEvent } from "@shared/utils/analytics";
import * as leaving from "@shared/utils/reportLeaving";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BroadcastSettings } from "../components/settings";
import { DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import type { DirectorSnapshot } from "../director/Director";
import { failureReason, GraphicsLost } from "../downloadProblem";
import { isExhibitionTV } from "../hooks/rendererEligibility";
import type { SceneStatus } from "../hooks/useBroadcastScene";
import { downloadStep, type PictureReport, playName } from "./events";
import { useBroadcastAnalytics } from "./useBroadcastAnalytics";
import { usePanelReport } from "./usePanelReport";
import { useStuckReport } from "./useStuckReport";
import { openVisit, visitDraws, visitFailed, visitFinished, visitReady } from "./visit";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));

const reports = (name: string) =>
  vi.mocked(sendEvent).mock.calls.filter(([sent]) => sent === name).map(([, params]) => params); // prettier-ignore

/** Ends the visit, as leaving the page does. */
let leave: () => void = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(sendEvent).mockClear();
});
afterEach(() => {
  leave();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Ready = Extract<SceneStatus, { phase: "ready" }>;
const ready = (quality: QualityLevel = "high", ratio = 1.5): Ready => {
  const scene = {
    stats: () => ({ quality, ratio, calls: 1, triangles: 1 }),
  } satisfies Pick<Ready["scene"], "stats">;
  return {
    phase: "ready",
    scene: scene as Ready["scene"],
    canvas: document.createElement("canvas"),
  };
};
const LOADING: SceneStatus = { phase: "loading", progress: 0 };

interface Props {
  settings?: Partial<BroadcastSettings>;
  timeOfDay?: TimeOfDay;
  status?: SceneStatus;
  leadsTo?: Parameters<typeof isExhibitionTV>[1];
  seasonGameId?: string;
  fullScreen?: boolean;
  popOut?: boolean;
  paused?: boolean;
  managing?: boolean;
  gameOver?: boolean;
  finalPlay?: number | null;
  isAway?: boolean;
}
const watch = (initialProps: Props) => {
  leave = openVisit();
  return visit(initialProps);
};
const visit = (initialProps: Props) =>
  renderHook(
    ({
      settings,
      timeOfDay = "day",
      status = LOADING,
      leadsTo = "home",
      seasonGameId,
      fullScreen = false,
      popOut = false,
      paused = false,
      managing = false,
      gameOver = false,
      finalPlay = null,
      isAway = false,
    }: Props) =>
      useBroadcastAnalytics({
        isAway,
        exhibitionTV: isExhibitionTV(
          settings?.watching ?? DEFAULT_BROADCAST_SETTINGS.watching,
          leadsTo,
          seasonGameId,
        ),
        settings: { ...DEFAULT_BROADCAST_SETTINGS, ...settings },
        timeOfDay,
        status,
        fullScreen,
        popOut,
        paused,
        managing,
        gameOver,
        finalPlay,
      }),
    { initialProps },
  );
const play = (frame: () => void, seconds: number) => {
  for (let i = 0; i < seconds * 50; i++) {
    vi.advanceTimersByTime(20);
    frame();
  }
};

describe("a visit to 3D", () => {
  it("does not report a TV visit, failure, or finish while Radio is active", () => {
    const view = visit({ status: { phase: "sound" } });
    vi.advanceTimersByTime(60_000);
    visitFailed("download");
    visitFinished({ pace: "realistic", manager: "off" });
    expect(visitReady()).toBe(0);
    view.rerender({ status: { phase: "sound" }, gameOver: true, finalPlay: 90 });
    view.unmount();
    expect(reports("broadcast_opened")).toEqual([]);
    expect(reports("broadcast_failed")).toEqual([]);
    expect(reports("broadcast_game_finished")).toEqual([]);
    expect(reports("broadcast_closed")).toEqual([]);
  });

  it("measures TV loading from the switch rather than the preceding Radio visit", () => {
    const view = renderHook(
      ({ picture, status }: { picture: boolean; status: SceneStatus }) => {
        React.useLayoutEffect(() => (picture ? openVisit() : undefined), [picture]);
        useBroadcastAnalytics({
          exhibitionTV: true,
          settings: DEFAULT_BROADCAST_SETTINGS,
          timeOfDay: "day",
          status,
          fullScreen: false,
          popOut: false,
          paused: false,
          managing: false,
          gameOver: false,
          finalPlay: null,
        });
      },
      { initialProps: { picture: false, status: { phase: "sound" } as SceneStatus } },
    );
    vi.advanceTimersByTime(60_000);
    view.rerender({ picture: true, status: LOADING });
    vi.advanceTimersByTime(2000);
    view.rerender({ picture: true, status: ready() });
    expect(reports("broadcast_opened")).toHaveLength(1);
    expect(reports("broadcast_ready")).toMatchObject([{ load: "first", load_seconds: 2 }]);
    view.rerender({ picture: false, status: { phase: "sound" } });
    expect(reports("broadcast_closed")).toEqual([{ visit_seconds: 2, finished: "no" }]);
    vi.advanceTimersByTime(30_000);
    view.rerender({ picture: true, status: LOADING });
    vi.advanceTimersByTime(1000);
    view.rerender({ picture: true, status: ready() });
    expect(reports("broadcast_opened")).toHaveLength(2);
    expect(reports("broadcast_ready")).toMatchObject([
      { load: "first", load_seconds: 2 },
      { load: "first", load_seconds: 1 },
    ]);
    view.unmount();
  });

  it("reports the loading time from the moment 3D was asked for, with the choices", () => {
    leave = openVisit();
    vi.advanceTimersByTime(1000);
    const view = visit({ settings: { commentary: "radio" }, timeOfDay: "night" });
    vi.advanceTimersByTime(2500);
    view.rerender({
      settings: { commentary: "radio" },
      timeOfDay: "night",
      status: ready(),
    });
    expect(reports("broadcast_ready")).toEqual([
      {
        load: "first",
        load_seconds: 3.5,
        quality: "high",
        camera: "auto",
        pace: "realistic",
        picture: "auto",
        time_of_day: "night",
        announcers: "radio",
        captions: "on",
        manager: "off",
        motion: "device",
        resolution: 100,
        sound: "on",
      },
    ]);
  });

  it("doesn't count the time away as loading when a picture comes back", () => {
    const view = watch({});
    view.rerender({ status: ready() });
    view.rerender({ status: LOADING, isAway: true });
    vi.advanceTimersByTime(1_800_000);
    view.rerender({ status: LOADING });
    vi.advanceTimersByTime(4000);
    view.rerender({ status: ready() });
    expect(reports("broadcast_ready")).toMatchObject([
      { load: "first" },
      { load: "again", load_seconds: 4 },
    ]);
  });

  it("does not call the next game's time of day somebody's choice", () => {
    const view = watch({ timeOfDay: "night", status: ready() });
    view.rerender({ timeOfDay: "day", status: ready() });
    vi.advanceTimersByTime(5000);
    expect(reports("broadcast_choice")).toEqual([]);
  });

  it("does not call a failed or abandoned start ready", () => {
    const view = watch({});
    visitFailed("download");
    view.rerender({ status: { phase: "failed", reason: "words" } });
    view.unmount();
    leave();
    expect(reports("broadcast_ready")).toEqual([]);
    expect(reports("broadcast_performance")).toEqual([]);
    expect(reports("broadcast_opened")).toHaveLength(1);
    expect(reports("broadcast_failed")).toEqual([{ reason: "download" }]);
    expect(reports("broadcast_closed")).toHaveLength(1);
  });

  it("does not call downloads failed that the browser cancels on its way out", () => {
    watch({});
    window.dispatchEvent(new Event("pagehide"));
    visitFailed("download", "connection");
    expect(reports("broadcast_left_loading")).toHaveLength(1);
    expect(reports("broadcast_failed")).toEqual([]);
    // Back from the browser's memory, where a real failure counts again.
    window.dispatchEvent(new Event("pageshow"));
    visitFailed("download", "missing");
    expect(reports("broadcast_failed")).toEqual([{ reason: "download", cause: "missing" }]);
  });

  it("counts one visit when the page is built twice in a row", () => {
    leave = openVisit();
    visit({}).unmount();
    leave();
    vi.advanceTimersByTime(100);
    watch({});
    vi.advanceTimersByTime(5000);
    expect(reports("broadcast_opened")).toHaveLength(1);
    expect(reports("broadcast_closed")).toHaveLength(0);
  });

  it("reports smoothness every five minutes and when leaving", () => {
    const status = ready();
    const view = watch({ status });
    play(view.result.current, 330);
    expect(reports("broadcast_performance")).toEqual([
      {
        renderer: "webgl",
        view: "exhibition_tv",
        quality: "high",
        sharpness: 150,
        watch_seconds: 300,
        fps: 50,
        slow_percent: 0,
        freezes: 0,
      },
    ]);
    view.unmount();
    leave();
    expect(reports("broadcast_performance")[1]).toMatchObject({ watch_seconds: 30 });
    expect(reports("broadcast_closed")).toEqual([{ visit_seconds: 330, finished: "no" }]);
  });

  it("separates Seat, Eyes and Exhibition TV even when the scene is reused", () => {
    const status = ready();
    const view = watch({ status });
    play(view.result.current, 12);
    view.rerender({ status, settings: { watching: "seat" } });
    for (let i = 0; i < 300; i++) {
      vi.advanceTimersByTime(50);
      view.result.current();
    }
    view.rerender({ status, settings: { watching: "eyes" } });
    play(view.result.current, 11);
    view.rerender({ status });
    play(view.result.current, 14);
    view.unmount();
    expect(reports("broadcast_performance")).toMatchObject([
      { view: "exhibition_tv", watch_seconds: 12, fps: 50 },
      { view: "seat", watch_seconds: 15, fps: 20 },
      { view: "eyes", watch_seconds: 11, fps: 50 },
      { view: "exhibition_tv", watch_seconds: 14, fps: 50 },
    ]);
  });

  it.each([{ leadsTo: "schedule" }, { leadsTo: "home", seasonGameId: "game" }] as const)(
    "keeps league TV out of Exhibition comparisons for %o",
    (place) => {
      const view = watch({ ...place, status: ready() });
      play(view.result.current, 12);
      view.unmount();
      expect(reports("broadcast_performance")).toMatchObject([
        { view: "league_tv", renderer: "webgl", watch_seconds: 12 },
      ]);
    },
  );

  it("waits for the verified live frame before reporting a start or measuring FPS", () => {
    const view = watch({});
    const scene = ready();
    const verifying = { ...scene, renderer: "webgpu", live: false } as const;
    view.rerender({ status: verifying });
    play(view.result.current, 12);
    expect(reports("broadcast_ready")).toEqual([]);
    view.rerender({ status: { ...verifying, live: true } });
    play(view.result.current, 15);
    view.unmount();
    expect(reports("broadcast_ready")).toMatchObject([{ load_seconds: 12 }]);
    expect(reports("broadcast_performance")).toMatchObject([
      { view: "exhibition_tv", renderer: "webgpu", watch_seconds: 15, fps: 50 },
    ]);
  });

  it("reports the old picture quality before measuring the new one", () => {
    const view = watch({ status: Object.assign(ready("high"), { renderer: "webgpu" as const }) });
    play(view.result.current, 20);
    view.rerender({ status: LOADING });
    view.rerender({ status: ready("low", 1) });
    play(view.result.current, 15);
    view.unmount();
    expect(reports("broadcast_performance")).toMatchObject([
      { renderer: "webgpu", quality: "high", watch_seconds: 20 },
      { renderer: "webgl", quality: "low", sharpness: 100, watch_seconds: 15 },
    ]);
  });

  it("reports when the page is hidden and counts no frames until it is back", () => {
    const view = watch({ status: ready() });
    play(view.result.current, 20);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    play(view.result.current, 60);
    hidden.mockReturnValue(false);
    play(view.result.current, 5);
    view.unmount();
    expect(reports("broadcast_performance")).toMatchObject([{ watch_seconds: 20 }]);
  });

  it("knows what became of the picture, for whoever leaves the page", () => {
    const setPicture = vi.spyOn(leaving, "setPicture");
    leave = openVisit();
    visitReady();
    visitFailed("graphics_lost");
    leave();
    expect(setPicture.mock.calls.flat().slice(-4)).toEqual(["loading", "shown", "failed", "none"]);
  });

  it("closes a visit that was given up on before the 3D code arrived", () => {
    leave = openVisit();
    vi.advanceTimersByTime(5000);
    leave();
    leave();
    expect(reports("broadcast_closed")).toEqual([{ visit_seconds: 5, finished: "no" }]);
  });

  it("says once when the page was put away before the picture appeared, and not after", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const putAway = () => document.dispatchEvent(new Event("visibilitychange"));
    leave = openVisit();
    vi.advanceTimersByTime(15_000);
    const drawn = { quality: "low", resolution: 100, loaded: 0, stage: "loading" } as const;
    const picture: PictureReport = { ...drawn };
    visitDraws(picture);
    picture.loaded = 65;
    putAway();
    window.dispatchEvent(new Event("pagehide"));
    expect(reports("broadcast_left_loading")).toEqual([{ seconds: 15, ...drawn, loaded: 65 }]);

    hidden.mockReturnValue(false);
    leave = openVisit();
    visitReady();
    hidden.mockReturnValue(true);
    putAway();
    expect(reports("broadcast_left_loading")).toHaveLength(1);
  });

  it("counts time in the pop-out window without judging its frames", () => {
    const status = ready();
    const view = watch({ status, popOut: true });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    for (let i = 0; i < 100; i++) {
      vi.advanceTimersByTime(250);
      view.result.current();
    }
    view.unmount();
    const [report] = reports("broadcast_performance");
    expect(report).toEqual({
      renderer: "webgl",
      view: "exhibition_tv",
      quality: "high",
      sharpness: 150,
      watch_seconds: 25,
    });
  });

  it("does not count a paused or finished game as watching", () => {
    const status = ready();
    const view = watch({ status });
    play(view.result.current, 20);
    view.rerender({ status, paused: true });
    play(view.result.current, 60);
    view.rerender({ status, gameOver: true });
    play(view.result.current, 60);
    view.unmount();
    expect(reports("broadcast_performance")).toMatchObject([{ watch_seconds: 20, freezes: 0 }]);
  });

  it("knows a game that ended here from one that was already over", () => {
    const over = watch({ status: ready(), gameOver: true, finalPlay: 90 });
    vi.advanceTimersByTime(2000);
    over.unmount();
    leave();
    const saved = watch({ status: ready() });
    vi.advanceTimersByTime(2000);
    saved.rerender({ status: ready(), gameOver: true });
    saved.unmount();
    leave();
    expect(reports("broadcast_game_finished")).toEqual([]);
    const view = watch({ status: ready(), managing: true });
    vi.advanceTimersByTime(2000);
    view.rerender({ status: ready(), managing: true, gameOver: true, finalPlay: 90 });
    view.unmount();
    leave();
    expect(reports("broadcast_game_finished")).toEqual([{ pace: "realistic", manager: "on" }]);
    expect(reports("broadcast_closed").map((p) => p?.finished)).toEqual(["no", "no", "yes"]);
  });

  it("reports one end when the park is rebuilt during the last play", () => {
    const view = watch({ status: ready() });
    view.rerender({ status: LOADING, gameOver: true, finalPlay: 90 });
    view.rerender({ status: ready(), gameOver: false, finalPlay: null });
    view.rerender({ status: ready(), gameOver: true, finalPlay: 90 });
    expect(reports("broadcast_game_finished")).toHaveLength(1);
  });

  it("reports what is left when a page that is already hidden closes", () => {
    const view = watch({ status: ready(), popOut: true });
    play(view.result.current, 20);
    window.dispatchEvent(new Event("pagehide"));
    expect(reports("broadcast_performance")).toMatchObject([{ watch_seconds: 20 }]);
  });

  it("reports a choice made just before leaving", () => {
    const view = watch({ status: ready() });
    view.rerender({ status: ready(), managing: true });
    view.unmount();
    expect(reports("broadcast_choice")).toEqual([{ setting: "manager", choice: "on" }]);
  });

  it("reports a changed choice once it has settled, not every camera on the way", () => {
    const status = ready();
    const view = watch({ status });
    for (const camera of ["center_field", "wide", "free"] as const) {
      act(() => void vi.advanceTimersByTime(300));
      view.rerender({ status, settings: { camera } });
    }
    vi.advanceTimersByTime(2000);
    view.rerender({ status, settings: { camera: "free" }, fullScreen: true });
    vi.advanceTimersByTime(2000);
    expect(reports("broadcast_choice")).toEqual([
      { setting: "camera", choice: "free" },
      { setting: "full_screen", choice: "on" },
    ]);
  });
});

describe("a stuck game", () => {
  const pitch = (endsHalf: boolean, seq = 4) => ({ kind: "pitch", seq, endsHalf }) as PlayEvent;
  const show = (settled: boolean) =>
    ({ settled, revealedSeq: 4, replaying: false }) as DirectorSnapshot;
  const game = { started: true, popOut: false, waitingForSomeone: false };
  const stuck = (last: PlayEvent | undefined, settled = true, options: Partial<typeof game> = {}) =>
    renderHook((props) => useStuckReport(props), {
      initialProps: { show: show(settled), last, ...game, ...options },
    });

  it("is reported once after half a minute without a pitch", () => {
    stuck(pitch(true));
    vi.advanceTimersByTime(29_000);
    expect(reports("broadcast_stuck")).toEqual([]);
    vi.advanceTimersByTime(300_000);
    expect(reports("broadcast_stuck")).toEqual([{ waiting_for: "game", stage: "between_innings" }]);
  });

  it("is not reported again after a pause", () => {
    const last = pitch(true);
    const view = stuck(last);
    vi.advanceTimersByTime(40_000);
    view.rerender({ show: show(true), last, ...game, waitingForSomeone: true });
    view.rerender({ show: show(true), last, ...game });
    vi.advanceTimersByTime(40_000);
    expect(reports("broadcast_stuck")).toHaveLength(1);
  });

  it("gives a play still being shown much longer", () => {
    stuck(pitch(false), false);
    vi.advanceTimersByTime(200_000);
    expect(reports("broadcast_stuck")).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(reports("broadcast_stuck")).toEqual([{ waiting_for: "picture", stage: "mid_inning" }]);
  });

  it("includes one that never throws its first pitch, after a long welcome", () => {
    stuck(undefined);
    stuck({ kind: "session", seq: 1 } as PlayEvent);
    vi.advanceTimersByTime(230_000);
    expect(reports("broadcast_stuck")).toEqual([]);
    vi.advanceTimersByTime(300_000);
    expect(reports("broadcast_stuck")).toHaveLength(2);
  });

  it("is noticed in the pop-out window", () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    stuck(pitch(false), true, { popOut: true });
    vi.advanceTimersByTime(31_000);
    expect(reports("broadcast_stuck")).toHaveLength(1);
  });

  it("is not a game that waits for a person, has not begun, is hidden or goes on", () => {
    stuck(pitch(false), true, { waitingForSomeone: true });
    stuck(undefined, true, { started: false });
    const going = stuck(pitch(false));
    for (let seq = 5; seq < 20; seq++) {
      vi.advanceTimersByTime(20_000);
      going.rerender({ show: show(true), last: pitch(false, seq), ...game });
    }
    going.unmount();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    stuck(pitch(false));
    vi.advanceTimersByTime(100_000);
    expect(reports("broadcast_stuck")).toEqual([]);
  });
});

it("tells download steps apart", () => {
  expect(downloadStep("available", "downloading")).toBe("started");
  expect(downloadStep("downloading", "downloading")).toBeNull();
  expect(downloadStep("saving", "saved")).toBe("finished");
  expect(downloadStep("downloading", "failed")).toBe("failed");
  expect(downloadStep("downloading", "available")).toBe("stopped");
  expect(downloadStep("available", "failed")).toBe("failed");
  expect(downloadStep("unavailable", "ready")).toBeNull();
});

it("tells failures apart", () => {
  expect(failureReason(new GraphicsLost())).toBe("graphics_lost");
  expect(failureReason(new TypeError("Failed to fetch"))).toBe("download");
  expect(failureReason(new TypeError("Load failed"))).toBe("download");
  expect(failureReason(new TypeError("network error"))).toBe("download");
  expect(failureReason(new TypeError("The network connection was lost."))).toBe("download");
  expect(failureReason(new Error("Unable to preload CSS for /a.css"))).toBe("download");
  expect(failureReason(new Error("Crowd file unavailable (404)"))).toBe("download");
  expect(failureReason(new TypeError("assets/broadcast/a.js: not on the server"))).toBe("download");
  expect(failureReason(new TypeError("x.load is not a function"))).toBe("crash");
});

it("names a play by its result", () => {
  const event = { kind: "pitch", outcome: "in_play", result: "homerun" } as PlayEvent;
  expect(playName(event)).toBe("homerun");
  expect(playName({ ...event, result: null } as PlayEvent)).toBe("in_play");
  expect(playName({ kind: "steal" } as PlayEvent)).toBe("steal");
});

describe("the panels over the picture", () => {
  const open = (panel: "settings" | "camera" | null) =>
    renderHook(({ panel, settings }) => usePanelReport(panel, settings), {
      initialProps: { panel, settings: DEFAULT_BROADCAST_SETTINGS },
    });

  it("reports once, on closing, whether anything was changed", () => {
    const view = open("settings");
    expect(reports("broadcast_panel")).toEqual([]);
    view.rerender({ panel: "settings", settings: { ...DEFAULT_BROADCAST_SETTINGS, sound: 0.4 } });
    view.rerender({ panel: null, settings: { ...DEFAULT_BROADCAST_SETTINGS, sound: 0.4 } });
    view.unmount();
    expect(reports("broadcast_panel")).toEqual([{ panel: "settings", changed: "yes" }]);
  });

  it("counts what the panel sets elsewhere, such as the manager's chime", () => {
    const view = renderHook(
      ({ panel, alerts }: { panel: "settings" | null; alerts: number }) =>
        usePanelReport(panel, DEFAULT_BROADCAST_SETTINGS, [alerts]),
      {
        initialProps: { panel: "settings", alerts: 1 } as {
          panel: "settings" | null;
          alerts: number;
        },
      },
    );
    view.rerender({ panel: "settings", alerts: 0 });
    view.rerender({ panel: null, alerts: 0 });
    expect(reports("broadcast_panel")).toEqual([{ panel: "settings", changed: "yes" }]);
  });

  it("distinguishes the main menu from settings over a game", () => {
    const view = renderHook(() => usePanelReport("menu", DEFAULT_BROADCAST_SETTINGS));
    view.unmount();
    expect(reports("broadcast_panel")).toEqual([{ panel: "menu", changed: "no" }]);
  });

  it("reports a camera menu that was closed without a choice", () => {
    const view = open("camera");
    view.rerender({ panel: null, settings: DEFAULT_BROADCAST_SETTINGS });
    expect(reports("broadcast_panel")).toEqual([{ panel: "camera", changed: "no" }]);
  });

  it("reports resolution, motion and all sound going off, but not a volume", () => {
    const view = watch({ status: ready() });
    view.rerender({ status: ready(), settings: { sound: 0.4 } });
    act(() => void vi.advanceTimersByTime(3000));
    view.rerender({ status: ready(), settings: { soundOff: true, renderScale: 75 } });
    act(() => void vi.advanceTimersByTime(3000));
    view.rerender({
      status: ready(),
      settings: { soundOff: true, renderScale: 75, motion: "reduce" },
    });
    act(() => void vi.advanceTimersByTime(3000));
    expect(reports("broadcast_choice")).toEqual([
      { setting: "resolution", choice: 75 },
      { setting: "sound", choice: "off" },
      { setting: "motion", choice: "reduce" },
    ]);
  });
});
