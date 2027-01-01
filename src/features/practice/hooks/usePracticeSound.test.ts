import { createStadiumAudio } from "@blipit/broadcast/audio";
import type { StadiumAudio } from "@blipit/broadcast/audio/types";
import { createPracticeWalt } from "@blipit/broadcast/booth/practice";
import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { usePracticeSound } from "./usePracticeSound";

vi.mock("@blipit/broadcast/audio", () => ({ createStadiumAudio: vi.fn() }));
vi.mock("@blipit/broadcast/booth/practice", () => ({ createPracticeWalt: vi.fn() }));

const VISIT = { seed: 1, isBack: false, isReady: false };
const PLATE = [0, 0.9, 0] as const;
const lasts = vi.fn();
const setVolume = vi.fn();
const playSound = vi.fn(() => ({ lasts }));
const prepareSounds = vi.fn();
const playCrowd = vi.fn();
const walt = {
  ...{ welcome: vi.fn(), welcomesFor: () => 3, swung: vi.fn(), setPaused: vi.fn(), setOn: vi.fn() },
  setCaptions: vi.fn(),
  dispose: vi.fn(),
};
let clock = 0;

beforeEach(() => {
  vi.spyOn(performance, "now").mockImplementation(() => clock * 1000);
  vi.mocked(createStadiumAudio).mockReturnValue({
    ...{ prepareSounds, playSound, playCrowd, unlock: () => Promise.resolve(), dispose: () => {} },
    ...{ setVolume, setExcitement: () => {}, setPaused: () => {} },
  } as unknown as StadiumAudio);
  vi.mocked(createPracticeWalt).mockReturnValue(walt);
});
afterEach(() => {
  vi.restoreAllMocks();
  lasts.mockClear();
  playSound.mockClear();
  prepareSounds.mockClear();
});

const comesIn = (seconds: number) =>
  ({
    cues: [{ t: 2, kind: "sound", sound: "pitch_hiss", at: PLATE, gain: 0.5, seconds }],
  }) as unknown as PlayScript;

it("lets the hiss end with the ball, also when a swing speeds the picture up again", () => {
  const { result, unmount } = renderHook(() => usePracticeSound("Mesa Foxes", false, VISIT));
  const hear = (at: number, from: number, to: number, rate: number, seconds = 0.4) => {
    clock = at;
    result.current.onHeard(comesIn(seconds), { from, to, rate });
  };
  hear(10, 1.95, 2, 0.25);
  expect(playSound).toHaveBeenCalledExactlyOnceWith(
    "pitch_hiss",
    PLATE,
    0.5,
    expect.closeTo(1.6),
    undefined,
  );
  hear(10.4, 2, 2.1, 0.25);
  expect(lasts).not.toHaveBeenCalled();
  hear(10.44, 2.1, 2.11, 1);
  expect(lasts).toHaveBeenCalledExactlyOnceWith(expect.closeTo(0.29));
  hear(10.54, 2.11, 2.21, 1);
  expect(lasts).toHaveBeenCalledOnce();
  // The bat meets the ball before that.
  hear(10.6, 2.21, 2.27, 1, 0.25);
  expect(lasts).toHaveBeenLastCalledWith(0);
  hear(11, 2.27, 2.7, 1);
  expect(lasts).toHaveBeenCalledTimes(2);
  expect(playSound).toHaveBeenCalledOnce();
  unmount();
});

/** How the ball met what it met: the sound follows it. */
const TOUCH = { speed: 40, slip: 12, off: 0.1 };

it("ends the swish at the crack, and lets that of a miss go on", () => {
  const { result, unmount } = renderHook(() => usePracticeSound("Mesa Foxes", false, VISIT));
  const hears = (sound: string) =>
    ({
      cues: [{ t: 2, kind: "sound", sound, at: PLATE, gain: 1, touch: TOUCH }],
    }) as unknown as PlayScript;
  const step = { from: 1.99, to: 2.01, rate: 1 };
  result.current.onSwing();
  expect(playSound).toHaveBeenLastCalledWith("bat_miss", PLATE, 1);
  result.current.onHeard(hears("net"), step);
  expect(lasts).not.toHaveBeenCalled();
  const hit = hears("bat_solid");
  result.current.onHeard(hit, step);
  result.current.onHeard(hit, { ...step, from: 2.01, to: 2.02 });
  // Once for every pitch and every swing, from the moment that is shown.
  expect(prepareSounds.mock.calls.filter(([cues]) => cues === hit.cues)).toEqual([
    [hit.cues, step.from],
  ]);
  // A late swing sets the clock back.
  const late = hears("bat_solid");
  result.current.onHeard(late, { ...step, from: 2.004, to: 1.996 });
  expect(prepareSounds).toHaveBeenLastCalledWith(late.cues, 1.996);
  expect(lasts).toHaveBeenCalledExactlyOnceWith(0);
  expect(playSound).toHaveBeenLastCalledWith("bat_solid", PLATE, 1, undefined, TOUCH);
  unmount();
});

it("gets a cheer for a home run, a hand for a long one, and nothing for a short one", () => {
  const { result, unmount } = renderHook(() => usePracticeSound("Mesa Foxes", false, VISIT));
  result.current.onLanded({ feet: 240, isGone: false });
  expect(playCrowd).not.toHaveBeenCalled();
  result.current.onLanded({ feet: 350, isGone: false });
  expect(playCrowd).toHaveBeenLastCalledWith("applause", expect.any(Number), 1);
  result.current.onLanded({ feet: 401, isGone: true });
  expect(playCrowd).toHaveBeenLastCalledWith("cheer", expect.any(Number), 1);
  unmount();
});

it("is as loud as the settings of the 3D game say, also when they change", () => {
  const { result, unmount } = renderHook(() => {
    usePracticeSound("Mesa Foxes", true, VISIT);
    return useBroadcastSettings();
  });
  const last = (channel: string) =>
    setVolume.mock.calls.findLast(([name]) => name === channel)?.[1];
  expect(last("effects")).toBeGreaterThan(0);
  act(() => result.current[1]({ soundOff: true }));
  expect([last("effects"), last("crowd"), last("booth")]).toEqual([0, 0, 0]);
  expect(walt.setOn).toHaveBeenLastCalledWith(false);
  act(() => result.current[1]({ soundOff: false }));
  expect(last("booth")).toBeGreaterThan(0);
  expect(walt.setOn).toHaveBeenLastCalledWith(true);
  unmount();
});

it("tells Walt what came of a swing, has him stop with the game, and leaves with him", () => {
  const { result, rerender, unmount } = renderHook(
    ({ paused }) => usePracticeSound("Mesa Foxes", paused, VISIT),
    { initialProps: { paused: false } },
  );
  const swing = { came: "homer", feet: 420, faster: false } as const;
  result.current.onSwung(swing);
  expect(walt.swung).toHaveBeenCalledExactlyOnceWith(swing);
  rerender({ paused: true });
  expect(walt.setPaused).toHaveBeenLastCalledWith(true);
  unmount();
  expect(walt.dispose).toHaveBeenCalled();
});

it("has Walt welcome everybody, new or back, once and while the picture loads", async () => {
  const visit = (isBack: boolean, isReady = false) =>
    renderHook(({ team, ...now }) => usePracticeSound(team, false, { seed: 1, isBack, ...now }), {
      initialProps: { team: "Mesa Foxes", isReady },
    });
  const fresh = visit(false);
  await act(async () => {});
  expect(walt.welcome).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isBack: false }));
  expect(fresh.result.current.welcomesFor()).toBe(3);
  fresh.unmount();
  const { result, rerender, unmount } = visit(true);
  await act(async () => {});
  expect(walt.welcome).toHaveBeenCalledTimes(2);
  const { isBack, isLate } = walt.welcome.mock.lastCall![0];
  expect(isBack).toBe(true);
  // However long the picture takes, it is only late once the first pitch is about to come.
  clock += 30;
  expect(isLate()).toBe(false);
  rerender({ team: "Mesa Foxes", isReady: true });
  // Unless that one waits for him.
  expect(isLate()).toBe(true);
  expect(result.current.welcomesFor()).toBe(3);
  expect(isLate()).toBe(false);
  clock += 1.1;
  expect(isLate()).toBe(true);
  rerender({ team: "Alden Aces", isReady: true });
  await act(async () => {});
  expect(walt.welcome).toHaveBeenCalledTimes(2);
  unmount();
  // Sound is allowed only by a later tap.
  const late = visit(true, true);
  clock += 3;
  await act(async () => {});
  expect(walt.welcome).toHaveBeenCalledTimes(2);
  late.unmount();
});

it("greets whoever reads along even if the browser never allows sound", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.mocked(createStadiumAudio).mockReturnValue({
    ...{ unlock: () => new Promise(() => {}), dispose: () => {}, setVolume },
    ...{ setExcitement: () => {}, setPaused: () => {} },
  } as unknown as StadiumAudio);
  walt.welcome.mockClear();
  const { unmount } = renderHook(() => usePracticeSound("Mesa Foxes", false, VISIT));
  await vi.advanceTimersByTimeAsync(900);
  expect(walt.welcome).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(walt.welcome).toHaveBeenCalledOnce();
  unmount();
  vi.useRealTimers();
});

it("lets a ball that the big net dropped be heard once, when it comes down", () => {
  const { result, unmount } = renderHook(() => usePracticeSound("Mesa Foxes", false, VISIT));
  const script = {
    // The rules have it land at 2.3, and the net that is seen at 3.
    cues: [{ t: 2.3, kind: "sound", sound: "dirt", at: PLATE, gain: 0.5, touch: TOUCH }],
    inNet: { t: 2, falls: (since: number) => [1, Math.max(0.04, 4 - 4 * since), 18] },
  } as unknown as PlayScript;
  for (let n = 0; n < 40; n++)
    result.current.onHeard(script, { from: 2 + n * 0.05, to: 2.05 + n * 0.05, rate: 1 });
  expect(playSound).toHaveBeenCalledExactlyOnceWith(
    "dirt",
    [1, expect.closeTo(0.05, 1), 18],
    0.5,
    undefined,
    TOUCH,
  );
  unmount();
});
