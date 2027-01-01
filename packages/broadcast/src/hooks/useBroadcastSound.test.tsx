import { showBefore } from "@blipit/scene3d/timeline/shows";
import type { Cue } from "@blipit/scene3d/timeline/types";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { FakeAudioContext } from "../audio/fakeAudio.testHelper";
import * as stadium from "../audio/stadiumAudio";
import type { CrowdMusic } from "../audio/types";
import * as booth from "../booth/index";
import { keyOf } from "../booth/recorded/library";
import { sponsorOf } from "../booth/writer/commercials";
import { COMMERCIALS } from "../booth/writer/phrases/commercials";
import { type BroadcastSettings, DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import type { PlayScript } from "../timeline/playScript";
import { useBroadcastSound } from "./useBroadcastSound";

/** A break that has one. */
const before = Array.from({ length: 9 }, (_, i) =>
  makeState({ gameInstanceId: `game-${i}`, inning: 2, atBat: 0 }),
).find(sponsorOf)!;
const script = { event: { seq: 1 } } as PlayScript;
const cue: Cue = { t: 0.5, kind: "organ", piece: "stretch", maxDuration: 45 };

/** What the stands hear about the music when the organist is asked for the song. */
const listen = async (
  settings: BroadcastSettings,
  [asked, during]: [Cue, PlayScript] = [cue, script],
  musicMaster = 1,
): Promise<(CrowdMusic | null)[]> => {
  const heard: (CrowdMusic | null)[] = [];
  const { result, unmount } = renderHook(() =>
    useBroadcastSound({
      identity: "Mesa Foxes",
      game: "a at b",
      settings,
      musicMaster,
      paused: false,
      state: makeState,
      onMusic: (music) => heard.push(music),
    }),
  );
  await act(async () => {
    window.dispatchEvent(new Event("pointerdown"));
    await vi.waitFor(() => expect(FakeAudioContext.latest).not.toBeNull());
    for (let i = 0; i < 60; i++) await Promise.resolve();
  });
  await act(async () => {
    result.current.onCue(asked, during, 0);
    for (let i = 0; i < 60; i++) await Promise.resolve();
  });
  unmount();
  return heard;
};

beforeEach(() => {
  FakeAudioContext.latest = null;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", (url: string) =>
    Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve({ name: /([^/]+)\.\w+$/.exec(url)?.[1] }),
      json: () => Promise.resolve({}),
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

it("waits for the reveal even if an earlier result cue has the same name", async () => {
  const create = booth.createBoothConductor;
  const heard = vi.fn();
  const spy = vi
    .spyOn(booth, "createBoothConductor")
    .mockImplementation((options) => ({ ...create(options), cue: heard }));
  try {
    const during = { ...script, revealAt: 4 };
    const early: Cue = { kind: "booth", beat: "result", t: 3.99 };
    await listen(DEFAULT_BROADCAST_SETTINGS, [early, during]);
    expect(heard).not.toHaveBeenCalled();
    await listen(DEFAULT_BROADCAST_SETTINGS, [{ ...early, t: 4 }, during]);
    expect(heard).toHaveBeenCalledExactlyOnceWith(1, "result");
  } finally {
    spy.mockRestore();
  }
});

it("lets the hiss of a pitch end when the ball gets there, at any speed and even if late", async () => {
  const create = stadium.createStadiumAudio;
  const played = vi.fn(() => null);
  const spy = vi
    .spyOn(stadium, "createStadiumAudio")
    .mockImplementation((options) => ({ ...create(options), playSound: played }));
  const at: [number, number, number] = [0, 0.9, 0];
  const hiss: Cue = { t: 2, kind: "sound", sound: "pitch_hiss", at, gain: 0.4, seconds: 0.45 };
  const { result, unmount } = renderHook(() =>
    useBroadcastSound({
      identity: "Mesa Foxes",
      game: "a at b",
      settings: DEFAULT_BROADCAST_SETTINGS,
      musicMaster: 1,
      paused: false,
      state: makeState,
      onMusic: () => {},
    }),
  );
  try {
    result.current.onCue(hiss, script, 0.07, 1.9);
    expect(played).toHaveBeenCalledExactlyOnceWith(
      "pitch_hiss",
      at,
      0.4,
      expect.closeTo(0.2, 5),
      undefined,
    );
    // Only its last moment would be left, which is a click.
    result.current.onCue(hiss, script, 0.39, 1);
    expect(played).toHaveBeenCalledOnce();
  } finally {
    unmount();
    spy.mockRestore();
  }
});

it("keeps the crowd behind the menu, and nobody for any other pause", () => {
  const create = stadium.createStadiumAudio;
  const setPaused = vi.fn();
  const spy = vi
    .spyOn(stadium, "createStadiumAudio")
    .mockImplementation((options) => ({ ...create(options), setPaused }));
  const { rerender, unmount } = renderHook(
    (pause: { paused: boolean; behindMenu?: boolean }) =>
      useBroadcastSound({
        identity: "Mesa Foxes",
        game: "a at b",
        settings: DEFAULT_BROADCAST_SETTINGS,
        state: makeState,
        onMusic: () => {},
        ...pause,
      }),
    { initialProps: { paused: true, behindMenu: true } },
  );
  try {
    expect(setPaused).toHaveBeenLastCalledWith(true, true);
    rerender({ paused: true, behindMenu: false });
    expect(setPaused).toHaveBeenLastCalledWith(true, false);
  } finally {
    unmount();
    spy.mockRestore();
  }
});

it("tells the stands when the song starts and when it is cut short", async () => {
  const [song, stop, ...rest] = await listen(DEFAULT_BROADCAST_SETTINGS);
  expect(song).toMatchObject({ sung: true });
  expect(song!.startsIn).toBeGreaterThan(1);
  expect(stop).toBeNull();
  expect(rest).toEqual([]);
});

it("tells them nothing with the sound off, so they keep their own time", async () => {
  const settings = { ...DEFAULT_BROADCAST_SETTINGS };
  const muted = { ...settings, volumes: { ...settings.volumes, music: 0 } };
  expect(await listen(muted)).toEqual([]);
});

it("silences the organ under the music master and keeps the saved stadium level", async () => {
  const level = DEFAULT_BROADCAST_SETTINGS.volumes.music;
  expect(await listen(DEFAULT_BROADCAST_SETTINGS, undefined, 0)).toEqual([]);
  expect(DEFAULT_BROADCAST_SETTINGS.volumes.music).toBe(level);
  expect((await listen(DEFAULT_BROADCAST_SETTINGS, undefined, 0.5))[0]).toMatchObject({
    sung: true,
  });
});
/** Songs and themes, by name, that were played. */
const played = () =>
  FakeAudioContext.latest!.nodes.flatMap(({ buffer, startedAt }) =>
    startedAt !== null && /^(walkup|tv)_/.test(buffer?.name ?? "") ? [buffer!.name] : [],
  );

it.each([
  ["tv", ["tv_break"]],
  ["radio", ["tv_break"]],
  ["seat", []],
  ["eyes", []],
] as const)("opens a break for somebody watching by %s with %j", async (watching, expected) => {
  const halfInning: Cue = { t: 0.4, kind: "organ", piece: "half_inning", maxDuration: 18 };
  await listen({ ...DEFAULT_BROADCAST_SETTINGS, watching }, [halfInning, script]);
  expect(played()).toEqual(expected);
});

it("does not begin the break's number at Brisk when a clap-along is about to start", async () => {
  const halfInning: Cue = { t: 0.4, kind: "organ", piece: "half_inning", maxDuration: 6 };
  const breaks = Array.from({ length: 40 }, (_, i) =>
    makeState({ gameInstanceId: `game-${i}`, inning: 3, atBat: 0 }),
  );
  const next = (show: string | null) => {
    const state = breaks.find(({ gameInstanceId }) => showBefore(gameInstanceId!, 3, 0) === show)!;
    return [halfInning, { event: { seq: 1, before: state } } as PlayScript] as [Cue, PlayScript];
  };
  const muted = { ...DEFAULT_BROADCAST_SETTINGS.muted, booth: true };
  const seat = { ...DEFAULT_BROADCAST_SETTINGS, watching: "seat", pacing: "brisk", muted } as const;
  expect(await listen(seat, next("clap"))).toEqual([]);
  expect(await listen(seat, next(null))).not.toEqual([]);
  expect(
    await listen({ ...seat, muted: DEFAULT_BROADCAST_SETTINGS.muted }, next("clap")),
  ).not.toEqual([]);
  expect(await listen({ ...seat, watching: "tv" }, next("clap"))).not.toEqual([]);
  expect(await listen({ ...seat, pacing: "realistic" }, next("clap"))).not.toEqual([]);
});

it.each([
  ["a home hitter who walks up", 1, "matchup", 1],
  ["a home hitter who is already up", 1, "between_pitches", 0],
  ["a visitor", 0, "matchup", 0],
] as const)("plays for %s", async (_, atBat, beat, songs) => {
  const atBatCue: Cue = { t: 0.6, kind: "organ", piece: "at_bat", maxDuration: 18 };
  const during = {
    event: { seq: 1, before: makeState({ atBat, batterIndex: [2, 4] }) },
    cues: [{ t: 0.4, kind: "booth", beat }],
  } as unknown as PlayScript;
  await listen(DEFAULT_BROADCAST_SETTINGS, [atBatCue, during]);
  expect(played()).toHaveLength(songs);
});

describe("the commercial in a break", () => {
  const LINES = ["read", "asks", "answer"];
  const heardBy = async (settings: BroadcastSettings) => {
    vi.stubGlobal("fetch", (url: string) => {
      const [said, asks, answer] = COMMERCIALS[sponsorOf(before)!];
      const clips = {
        play_by_play: { [keyOf(said)]: "read", [keyOf(answer)]: "answer" },
        color: { [keyOf(asks)]: "asks" },
      };
      if (url.endsWith(".json")) {
        return Promise.resolve(Response.json({ styles: ["television", "radio"], clips }));
      }
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve({ name: /([^/]+)\.\w+$/.exec(url)?.[1] }),
      });
    });
    const cues: Cue[] = [
      { t: 5, kind: "booth", beat: "half_break" },
      { t: 60, kind: "booth", beat: "windup" },
    ];
    const during = { event: { seq: 1, before }, cues } as unknown as PlayScript;
    await listen(settings, [cues[0], during]);
    return FakeAudioContext.latest!.nodes.flatMap(({ buffer, startedAt }) =>
      startedAt !== null && LINES.includes(buffer?.name ?? "") ? [buffer!.name] : [],
    );
  };
  const inTheSeat: BroadcastSettings = {
    ...DEFAULT_BROADCAST_SETTINGS,
    watching: "seat",
    muted: { ...DEFAULT_BROADCAST_SETTINGS.muted, booth: true },
  };

  it("comes from the loudspeakers for somebody in the stands without announcers", async () => {
    expect(await heardBy(inTheSeat)).toEqual(LINES);
  });

  it("does not when there are announcers to read it, on TV, or in a fast game", async () => {
    expect(await heardBy({ ...inTheSeat, muted: DEFAULT_BROADCAST_SETTINGS.muted })).toEqual([]);
    expect(await heardBy({ ...inTheSeat, watching: "tv" })).toEqual([]);
    expect(await heardBy({ ...inTheSeat, pacing: "fast" })).toEqual([]);
  });
});
