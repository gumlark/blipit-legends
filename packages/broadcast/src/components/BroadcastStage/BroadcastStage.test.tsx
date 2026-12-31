import * as React from "react";

import type { ContextValue, PlayEvent } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import { theme } from "@shared/theme";
import { act, render } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { makeMatchupState, playGame } from "@test/helpers/broadcast";

import { useBroadcastAnalytics } from "../../analytics/useBroadcastAnalytics";
import { playOfTheGame, rememberPlays } from "../../highlights/bestPlays";
import { useBroadcastLoop, useBroadcastScene } from "../../hooks/useBroadcastScene";
import { useBroadcastSound } from "../../hooks/useBroadcastSound";
import type { BroadcastScene } from "../../renderer/scene/BroadcastScene";
import BroadcastOverlay from "../BroadcastOverlay/index";
import { BROADCAST_SETTINGS_KEY, DEFAULT_BROADCAST_SETTINGS } from "../settings";
import BroadcastStage, { type BroadcastStageProps } from ".";

const heard = vi.hoisted(() => ({ line: undefined as 0 | 1 | 2 | null | undefined }));
const hearScreen = vi.hoisted(() => vi.fn());
const { holdClips, speakers } = vi.hoisted(() => {
  const holdClips = vi.fn();
  const speakers = {
    ...{ playCrowd: vi.fn(), playOrgan: vi.fn(), playClapAlong: vi.fn() },
    ...{ setExcitement: vi.fn(), setListener: vi.fn(), holdClips },
  };
  return { holdClips, speakers };
});
const setWeather = vi.hoisted(() => vi.fn());
const played = vi.hoisted(() => ({ events: [] as PlayEvent[] }));
const setScoreboard = vi.hoisted(() => vi.fn((_: object) => false));

vi.mock("@feat/gameplay/context/index", async (load) => ({
  ...(await load<object>()),
  usePlayEvents: () => played.events,
}));
vi.mock("../../hooks/useBroadcastSound", () => ({
  useBroadcastSound: vi.fn(() => ({
    ...{ caption: null, voice: "silent", voiceReason: null },
    ...{ audio: () => speakers, commercialLine: () => heard.line },
    ...{ whenReady: () => Promise.resolve(), readsLineups: () => false },
    ...{ onScript: vi.fn(), onTalk: vi.fn(), onCue: vi.fn(), onRevised: vi.fn(), onFlush: vi.fn() },
  })),
}));
vi.mock("../../hooks/autoQuality", () => ({ autoQuality: () => "low" }));
vi.mock("../../hooks/useBroadcastScene", () => ({
  useBroadcastLoop: vi.fn(),
  useBroadcastScene: vi.fn(),
}));
const planners = vi.hoisted(() => ({ open: 0, started: 0 }));
vi.mock("../../director/planner", () => ({
  WorkerPlanner: class {
    start() {
      planners.started++;
      planners.open++;
    }
    plan = () => null;
    close = () => void planners.open--;
  },
}));
vi.mock("../../analytics/useBroadcastAnalytics", () => ({ useBroadcastAnalytics: vi.fn() }));
vi.mock("../BroadcastOverlay/index", () => ({ default: vi.fn(() => null) }));
vi.mock("../Binoculars/index", () => ({ default: () => null }));

const props: BroadcastStageProps = {
  savedLooks: {},
  manager: {
    controls: null,
    tuning: { values: DEFAULT_MANAGER_DECISION_VALUES, onChange: vi.fn(), onReset: vi.fn() },
  },
  alerts: { volume: 0.5, onVolumeChange: vi.fn(), onToggleMute: vi.fn() },
  paused: false,
  onPausedChange: vi.fn(),
  onPlaysUnseenChange: vi.fn(),
  isCommitting: false,
  bestPlays: { plays: [], partial: false },
  onUnavailable: vi.fn(),
};
const context: ContextValue = {
  ...makeMatchupState(),
  log: [],
  dispatchLog: vi.fn(),
  dispatch: vi.fn(),
};
/** The same `game` twice means that nothing in it has changed. */
const stage = (game = context, overrides: Partial<BroadcastStageProps> = {}) => (
  <ThemeProvider theme={theme}>
    <GameContext.Provider value={game}>
      <BroadcastStage {...props} {...overrides} />
    </GameContext.Provider>
  </ThemeProvider>
);

beforeEach(() => {
  heard.line = undefined;
  played.events = [];
  const scene = {
    ...{
      setScoreboard,
      setWeather,
      hearScreen,
      resize: vi.fn(),
      drawingSize: () => null,
      stats: () => ({ quality: "low" }),
      react: vi.fn(),
      keepTime: vi.fn(),
    },
    seat: { sit: vi.fn() },
    eyes: { choose: vi.fn() },
  } as unknown as BroadcastScene;
  const canvas = document.createElement("canvas");
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "ready", scene, canvas });
});
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it.each([
  ["device", false, false],
  ["device", true, true],
  ["reduce", false, true],
  ["reduce", true, true],
] as const)("combines %s with device motion reduction %s", async (motion, device, expected) => {
  const media = window.matchMedia.bind(window);
  const query = vi.spyOn(window, "matchMedia").mockImplementation((value) => {
    const list = media(value);
    if (value === "(prefers-reduced-motion: reduce)") {
      Object.defineProperty(list, "matches", { value: device, configurable: true });
    }
    return list;
  });
  try {
    localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify({ motion, captionSize: "larger" }));
    await act(async () => render(stage()));
    const scene = vi.mocked(useBroadcastScene).mock.lastCall![0];
    expect(scene.reducedMotion).toBe(expected);
    expect(scene.settings).toEqual({
      ...DEFAULT_BROADCAST_SETTINGS,
      motion,
      captionSize: "larger",
    });
  } finally {
    query.mockRestore();
  }
});

it("starts the worker that plans the picture only once there is one, and stops it with it", async () => {
  planners.started = 0;
  const picture = useBroadcastScene as unknown as { (): object };
  const drawn = vi.mocked(picture).getMockImplementation()!();
  const show = (status: object) => vi.mocked(useBroadcastScene).mockReturnValue(status as never);
  show({ phase: "sound" });
  const { rerender, unmount } = await act(async () => render(stage()));
  expect(planners).toEqual({ open: 0, started: 0 });
  for (const [status, open, started] of [
    [{ phase: "loading", progress: 0.3 }, 0, 0],
    [drawn, 1, 1],
    [{ phase: "sound" }, 0, 1],
    [drawn, 1, 2],
  ] as const) {
    show(status);
    await act(async () => rerender(stage()));
    expect(planners).toEqual({ open, started });
  }
  unmount();
  expect(planners.open).toBe(0);
});

it("keeps one clock while switching from a muted field to sound and back", async () => {
  const saved = JSON.stringify({ ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" });
  localStorage.setItem(BROADCAST_SETTINGS_KEY, saved);
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "sound" });
  const field = { showField: true, announcementMaster: 0, paused: true };
  const { rerender } = await act(async () => render(stage(context, field)));
  const loop = () => vi.mocked(useBroadcastLoop).mock.lastCall![0];
  const { director } = loop();
  expect(loop().onFieldFrame).toBeTypeOf("function");
  for (const showField of [false, true]) {
    await act(async () => rerender(stage(context, { ...field, showField })));
    expect(loop().director).toBe(director);
    expect(!!loop().onFieldFrame).toBe(showField);
    expect(vi.mocked(useBroadcastSound).mock.lastCall![0].settings.muted).toMatchObject({
      booth: true,
      pa: true,
    });
  }
  expect(localStorage.getItem(BROADCAST_SETTINGS_KEY)).toBe(saved);
});

it("carries the field mute into audio-only Radio without replacing saved faders", async () => {
  const saved = JSON.stringify({ ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" });
  localStorage.setItem(BROADCAST_SETTINGS_KEY, saved);
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "sound" });
  const { rerender } = await act(async () => render(stage(context, { announcementMaster: 0 })));
  const heardMix = () => vi.mocked(useBroadcastSound).mock.lastCall![0].settings;
  expect(heardMix().muted).toMatchObject({ booth: true, pa: true, crowd: false });
  expect(heardMix().volumes).toMatchObject({ booth: 0, pa: 0 });
  await act(async () => rerender(stage(context, { announcementMaster: 0, musicMaster: 0 })));
  expect(Object.values(heardMix().muted).every(Boolean)).toBe(true);
  await act(async () => rerender(stage(context, { announcementMaster: 0.5 })));
  expect(heardMix().volumes).toMatchObject({ booth: 0.5, pa: 0.3 });
  expect(localStorage.getItem(BROADCAST_SETTINGS_KEY)).toBe(saved);
});

it("leaves the TV booth and PA at the saved levels with Radio muted", async () => {
  await act(async () => render(stage(context, { announcementMaster: 0 })));
  const { settings } = vi.mocked(useBroadcastSound).mock.lastCall![0];
  expect(settings.volumes).toEqual(DEFAULT_BROADCAST_SETTINGS.volumes);
  expect(settings.muted).toEqual(DEFAULT_BROADCAST_SETTINGS.muted);
});

it("shows the weather of the moment, and none in a game from before there was any", async () => {
  const windy = { temperatureF: 58, windMph: 14, windTowardDeg: 90 };
  const { rerender } = await act(async () => render(stage({ ...context, weather: windy })));
  expect(setWeather).toHaveBeenLastCalledWith(windy);
  const turned = { ...windy, windTowardDeg: 180 };
  await act(async () => rerender(stage({ ...context, weather: turned })));
  expect(setWeather).toHaveBeenLastCalledWith(turned);
  await act(async () => rerender(stage({ ...context, weather: null })));
  expect(setWeather).toHaveBeenLastCalledWith(null);
});

it("tells the big screen how far the commercial has been read, line by line", async () => {
  const { rerender } = await act(async () => render(stage()));
  for (const line of [null, 0, 1, 2] as const) {
    heard.line = line;
    await act(async () => rerender(stage()));
    expect(setScoreboard.mock.lastCall![0]).toMatchObject({ commercialLine: line });
  }
});

it.each([
  ["from the first sight of the park", { introduced: false }, true],
  ["no longer once the teams were introduced", { introduced: true }, false],
  ["not in a game that is under way", { introduced: false, inning: 2 }, false],
])("welcomes people on the big screen %s", async (_, { introduced, ...change }, opening) => {
  const game = { ...context, gameInstanceId: "game-1", ...change };
  localStorage.setItem("broadcastIntroduced", JSON.stringify(introduced ? ["game-1"] : []));
  await act(async () => render(stage(game)));
  expect(setScoreboard.mock.lastCall![0]).toMatchObject({ opening });
});

it.each(["day", "sunset", "night"] as const)(
  "shows and reports a game played at %s, whatever the settings say",
  async (timeOfDay) => {
    await act(async () => render(stage({ ...context, timeOfDay })));
    expect(vi.mocked(useBroadcastScene).mock.lastCall![0].timeOfDay).toBe(timeOfDay);
    expect(vi.mocked(useBroadcastAnalytics).mock.lastCall![0].timeOfDay).toBe(timeOfDay);
  },
);

it("keeps the loading picture up until the game has been drawn", async () => {
  const ready = vi.mocked(useBroadcastScene).getMockImplementation()!;
  const opened = ready({} as never);
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "loading", progress: 0.3 });
  const { rerender, ...screen } = render(stage());
  expect(screen.getByRole("status")).toHaveTextContent("Opening the ballpark…");
  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "0.3");
  expect(holdClips).toHaveBeenLastCalledWith(true);

  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "loading", progress: 0.65 });
  await act(async () => rerender(stage()));
  // One element, so each change of words is read out once.
  expect(screen.getByRole("status")).toHaveTextContent("Setting up the cameras…");
  expect(holdClips).toHaveBeenLastCalledWith(false);

  vi.mocked(useBroadcastScene).mockReturnValue(opened);
  await act(async () => rerender(stage()));
  const picture = screen.getByTestId("broadcast-stage");
  expect(picture).toHaveAttribute("data-ready", "true");
  expect(picture).not.toHaveAttribute("data-picture");
  expect(screen.getByRole("progressbar")).toBeVisible();

  const { onFirstPicture } = vi.mocked(useBroadcastLoop).mock.lastCall![0];
  act(() => onFirstPicture!());
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  expect(picture).toHaveAttribute("data-picture", "live");

  // A new picture, after a change of quality or a visit to Radio, starts out black again.
  for (const between of [{ phase: "loading", progress: 0 }, { phase: "sound" }] as const) {
    vi.mocked(useBroadcastScene).mockReturnValue(between);
    await act(async () => rerender(stage()));
    vi.mocked(useBroadcastScene).mockReturnValue(opened);
    await act(async () => rerender(stage()));
    expect(screen.getByRole("progressbar")).toBeVisible();
    act(() => vi.mocked(useBroadcastLoop).mock.lastCall![0].onFirstPicture!());
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  }
});

it("lets the sounds load when there will be no picture", async () => {
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "sound" });
  let queryByTestId!: ReturnType<typeof render>["queryByTestId"];
  await act(async () => void ({ queryByTestId } = render(stage())));
  expect(holdClips).toHaveBeenCalled();
  expect(holdClips).not.toHaveBeenCalledWith(true);
  expect(queryByTestId("broadcast-loading")).not.toBeInTheDocument();
});

it.each([
  ["seat", "off", 1],
  ["seat", "on", 0],
  ["tv", "off", 0],
] as const)(
  "from the %s with announcers %s, hears a show %i times",
  async (watching, booth, times) => {
    const muted = { booth: booth === "off" };
    localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify({ watching, muted }));
    await act(async () => render(stage()));
    const ask = hearScreen.mock.lastCall![0];
    act(() => ask("clap", 10));
    act(() => ask("loud", 5));
    expect(speakers.playClapAlong).toHaveBeenCalledTimes(times);
    expect(speakers.playCrowd).toHaveBeenCalledTimes(times);
  },
);

it.each([
  ["home", 1, 1, 1],
  ["home, with a new hitter,", 1, 0, 0],
  ["visitors", 0, 1, 0],
] as const)(
  "has a fanfare when the %s bat and the screen wants noise",
  async (_, atBat, strikes, times) => {
    setScoreboard.mockReturnValueOnce(true);
    await act(async () => render(stage({ ...context, atBat, strikes })));
    expect(speakers.playCrowd).toHaveBeenCalledWith("applause", 0.9, 1);
    expect(speakers.playOrgan).toHaveBeenCalledTimes(times);
  },
);

it("follows the last out with the play of the game, and shows the score as it stood", async () => {
  const { events, final } = playGame(42);
  const last = events[events.length - 1];
  const bestPlays = { plays: rememberPlays([], events), partial: false };
  const biggest = playOfTheGame(bestPlays, last)!;
  const during: ContextValue = { ...context, ...last.before };
  const over: ContextValue = { ...context, ...final };
  const overlay = () => vi.mocked(BroadcastOverlay).mock.lastCall![0];
  const { rerender } = await act(async () => render(stage(during)));
  played.events = [last];
  await act(async () => rerender(stage(over, { bestPlays })));
  const { director } = vi.mocked(useBroadcastLoop).mock.lastCall![0];
  const goOn = async (until: () => boolean | undefined) => {
    for (let i = 0; i < 2000 && !until(); i++) await act(async () => director.advance(0.1));
    expect(until()).toBe(true);
  };
  await goOn(() => director.snapshot().unfolding);
  expect(overlay()).toMatchObject({ expectsPlayOfTheGame: true, playOfTheGame: null });
  await goOn(() => overlay().replayComing);
  expect(overlay().expectsPlayOfTheGame).toBe(false);
  await goOn(() => !!overlay().playOfTheGame);
  expect(overlay().playOfTheGame!.script.event).toBe(biggest);
  const boardScore = () => (setScoreboard.mock.lastCall![0] as { score: readonly number[] }).score;
  expect(boardScore()).toEqual(biggest.before.score);
  await goOn(() => overlay().playOfTheGame === null);
  expect(boardScore()).toEqual(final.score);
  expect(overlay()).toMatchObject({ autoReplay: false, expectsPlayOfTheGame: false });
});

it.each([true, false])(
  "waits for its picture when a phone took it away in the background, heard: %s",
  async (heard) => {
    const away = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const look = (hidden: boolean) =>
      act(async () => {
        away.mockReturnValue(hidden);
        document.dispatchEvent(new Event("visibilitychange"));
      });
    const sound = vi.mocked(useBroadcastSound).getMockImplementation()!;
    if (heard)
      vi.mocked(useBroadcastSound).mockImplementation((o) => ({ ...sound(o), voice: "neural" }));
    const onUnavailable = vi.fn();
    const { rerender } = render(stage(context, { onUnavailable }));
    await look(true);
    const lost = { phase: "failed", reason: "Lost", cause: "graphics_lost" } as never;
    vi.mocked(useBroadcastScene).mockReturnValue(lost);
    await act(async () => rerender(stage(context, { onUnavailable })));
    // By ear the game goes on, voices included. Otherwise it stands still.
    expect(vi.mocked(useBroadcastLoop).mock.lastCall![0].status.phase).toBe(
      heard ? "sound" : "loading",
    );
    expect(holdClips).toHaveBeenLastCalledWith(!heard);

    vi.mocked(useBroadcastScene).mockReturnValue({ phase: "loading", progress: 0 });
    await look(false);
    expect(vi.mocked(useBroadcastScene).mock.lastCall![0].attempt).toBe(1);
    expect(vi.mocked(useBroadcastLoop).mock.lastCall![0].status.phase).toBe("loading");
    expect(onUnavailable).not.toHaveBeenCalled();

    // Once per return. After that the game goes on in Classic.
    vi.mocked(useBroadcastScene).mockReturnValue(lost);
    await act(async () => rerender(stage(context, { onUnavailable })));
    expect(onUnavailable).toHaveBeenCalledWith("Lost", undefined);
    away.mockRestore();
    vi.mocked(useBroadcastSound).mockImplementation(sound);
  },
);

it("isn't heard behind another app when its first picture fails there", async () => {
  const away = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  const sound = vi.mocked(useBroadcastSound).getMockImplementation()!;
  vi.mocked(useBroadcastSound).mockImplementation((o) => ({ ...sound(o), voice: "neural" }));
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "loading", progress: 0 });
  const { rerender } = render(stage());
  vi.mocked(useBroadcastScene).mockReturnValue({ phase: "failed", reason: "Lost" } as never);
  await act(async () => rerender(stage()));
  expect(vi.mocked(useBroadcastLoop).mock.lastCall![0].status.phase).toBe("loading");
  away.mockRestore();
  vi.mocked(useBroadcastSound).mockImplementation(sound);
});
