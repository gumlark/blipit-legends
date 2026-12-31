import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { SwingAnswer } from "@blipit/engine";
import type { ActorTrack, Cue } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { PitchCall, PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import { describe, expect, it, vi } from "vitest";

import { BattingRound, type Outcome } from "./battingRound";
import type { Landing } from "./landing";
import type { LivePitch } from "./livePitch";
import { LOFT } from "./words";

/** When its picture begins, the pitcher winds up, and the ball leaves the hand and gets to the plate. */
const { BEGINS, WINDS_UP, RELEASE, PLATE, FLIES, CROWD } = vi.hoisted(() => ({
  BEGINS: 6,
  WINDS_UP: 7,
  RELEASE: 8,
  PLATE: 8.4,
  FLIES: 1.5,
  CROWD: 0.1,
}));

// The picture of a pitch: nothing is drawn or thrown, only its moments are there.
vi.mock("./livePitch", async () => {
  const { touchedIt } = await vi.importActual<typeof import("./words")>("./words");
  return {
    TOO_LATE: 0.13,
    showPitch: (event: PitchEvent): LivePitch => ({
      script: {
        event,
        actors: [{ role: "P", segments: [{ t0: WINDS_UP }] } as ActorTrack],
        ball: [{ t0: PLATE, t1: 60, kind: "dead", at: [0, 0, 0] }],
        cues: [],
      } as unknown as PlayScript,
      release: RELEASE,
      plate: PLATE,
      stop: null,
    }),
    showSwing: (
      pitch: LivePitch,
      event: PitchEvent,
      { now, from = now, swings }: { now: number; from?: number; swings: number },
    ) => ({
      ...pitch,
      script: {
        ...pitch.script,
        event,
        cues: touchedIt(event) ? [{ kind: "crowd", t: swings + CROWD } as Cue] : [],
      },
      meets: swings,
      cracks: Math.max(from, swings),
      back: 0,
    }),
  } satisfies Partial<typeof import("./livePitch")>;
});
vi.mock("./followOn", () => ({
  isDelivery: () => true,
  followOn: (pitch) => ({ pitch, begins: BEGINS, takes: 6.5, pours: false, isNewBucket: false }),
}) satisfies Partial<typeof import("./followOn")>); // prettier-ignore
vi.mock("./landing", () => ({
  landingOf: (_, hitAt): Landing => ({ t: hitAt + FLIES, at: [0, 0, -90], feet: 295 }),
}) satisfies Partial<typeof import("./landing")>); // prettier-ignore
vi.mock("./downswing", () => ({
  CRAWLS: 0.001,
  startsDown: (script) => script,
}) satisfies Partial<typeof import("./downswing")>); // prettier-ignore

const FRAME = 1 / 60;
const SLOWER = 3.5;
/** Seconds in a real game's time up to which these bats still touch the ball. */
const REACHES = 0.05;
const spot = { x: 0.1, y: -0.2 };
const seen = { x: 0.5, y: 0.2 };

const newRound = ({ timing = 1, read = 1 } = {}) => {
  const outcomes: Outcome[] = [];
  const shown: [Outcome, Landing | null][] = [];
  const swings: Extract<SwingAnswer, { swing: true }>[] = [];
  const thrown: PitchCall[] = [];
  const asked = { kind: "fourSeam" as PitchCall["kind"], slower: SLOWER };
  const game = {
    kinds: ["fourSeam", "changeup"],
    pitch: (_: number, call: PitchCall) => {
      thrown.push(call);
      return {
        flight: { arrives: PLATE - RELEASE, spot, seen },
        answer: (swing: SwingAnswer) => {
          if (swing.swing !== true) return { kind: "pitch", outcome: "ball" };
          swings.push(swing);
          const isHit = Math.abs(swing.at - (PLATE - RELEASE)) < REACHES;
          return { kind: "pitch", outcome: isHit ? "in_play" : "swinging_strike" };
        },
      };
    },
  } as unknown as PracticeGame;
  const round = new BattingRound({
    game: () => game,
    choose: () => ({ kind: asked.kind, target: { x: 0, y: 0 } }),
    slower: () => asked.slower,
    forgiving: () => ({ timing, read }),
    onSettled: (outcome) => outcomes.push(outcome),
    onShown: (outcome, landing) => shown.push([outcome, landing]),
  });
  return { round, asked, outcomes, shown, swings, thrown };
};
type Made = ReturnType<typeof newRound>;

const run = (round: BattingRound, until: () => boolean) => {
  let seconds = 0;
  for (; !until() && seconds < 60; seconds += FRAME) round.advance(FRAME);
  expect(seconds).toBeLessThan(60);
  return seconds;
};
/** Taps so that the bat gets there `off` seconds after the ball, in a real game's time. */
const swingAt = (round: BattingRound, off = 0) => {
  const tap = PLATE + off - 0.015 / SLOWER;
  run(round, () => round.time >= tap - FRAME / SLOWER);
  round.advance((tap - round.time) * SLOWER);
  return round.swing({ since: 0 });
};
/** At a ball that is about to get there. */
const aboutToGetThere = (made: Made) => {
  run(made.round, () => made.round.time >= PLATE - 0.01);
  return made;
};

describe("the clock of a pitch", () => {
  it("has the first pitch wait for a welcome, and no other one", () => {
    const { round } = newRound();
    const comes = () => round.picture.release - round.time;
    expect(comes()).toBe(RELEASE - BEGINS);
    round.waitFor(1);
    expect(comes()).toBe(RELEASE - BEGINS);
    round.waitFor(5.5);
    expect(comes()).toBe(5.5);
    round.advance(FRAME);
    const began = comes();
    round.waitFor(7);
    expect(comes()).toBe(began);
    run(round, () => round.isOver);
    round.next();
    round.waitFor(9);
    expect(comes()).toBe(RELEASE - BEGINS);
  });

  it("shows the pitch slower and the rest at its own speed", () => {
    const { round } = newRound();
    expect(round.isSlowed).toBe(true);
    expect(run(round, () => round.time >= RELEASE)).toBeCloseTo(RELEASE - BEGINS, 0);
    expect(run(round, () => round.time >= PLATE)).toBeCloseTo((PLATE - RELEASE) * SLOWER, 1);
    run(round, () => round.time > PLATE + 0.14);
    expect(round.rate).toBe(1);
  });

  it("says that it is time to swing as the ball gets there and not before", () => {
    const { round } = newRound();
    expect(round.timing).toBeNull();
    run(round, () => round.time >= RELEASE);
    expect(round.timing!.isNow).toBe(false);
    expect(round.timing!.ahead).toBeCloseTo(1, 1);
    run(round, () => round.timing?.isNow === true);
    expect(Math.abs(round.time - PLATE)).toBeLessThan(0.007);
    round.swing({ since: 0 });
    expect(round.timing).toBeNull();
  });
});

describe("a swing", () => {
  it("counts only once the ball is thrown, and once at each pitch", () => {
    const { round, swings } = newRound();
    expect(round.waiting).toBe(true);
    expect(round.swing({ since: 0 })).toBe(false);
    expect(swingAt(round)).toBe(true);
    expect(round.swing({ since: 0 })).toBe(false);
    run(round, () => round.isOver);
    expect(round.swing({ since: 0 })).toBe(false);
    expect(swings).toHaveLength(1);
    round.next();
    expect(swingAt(round)).toBe(true);
  });

  it("comes too late once the ball has long gone by", () => {
    const { round } = newRound();
    run(round, () => round.time > PLATE + 0.13);
    expect(round.swing({ since: 0 })).toBe(false);
  });

  it.each([
    [0.04, true],
    [-0.04, true],
    [0.07, false],
  ])("says that it was %s s off, and whether it touched the ball", (off, touched) => {
    const { round, outcomes, swings } = newRound();
    swingAt(round, off);
    run(round, () => outcomes.length > 0);
    expect(outcomes).toMatchObject([{ touched, stopped: null }]);
    expect(outcomes[0]!.off).toBeCloseTo(off, 3);
    expect(swings[0]!.at).toBeCloseTo(PLATE - RELEASE + off, 3);
    expect(round.hitAt === null).toBe(!touched);
  });

  it("shows a ball let go as just that", () => {
    const { round, outcomes, swings } = newRound();
    run(round, () => round.isOver);
    expect(outcomes).toMatchObject([{ off: null, touched: false, event: { outcome: "ball" } }]);
    expect(swings).toHaveLength(0);
  });

  it("is forgiven what the level forgives, in time and in reading the pitch", () => {
    const { round, outcomes, swings } = newRound({ timing: 0.3, read: 0.5 });
    swingAt(round, 0.1);
    run(round, () => outcomes.length > 0);
    expect(outcomes[0]!.off).toBeCloseTo(0.03, 3);
    expect(swings[0]!.aim.x).toBeCloseTo(0.3, 6);
    expect(swings[0]!.aim.y).toBeCloseTo(0.005, 6);
  });

  it("asks the engine once, when the finger has said where to", () => {
    const { round, outcomes, swings } = aboutToGetThere(newRound());
    round.swing({ since: 0, mayFlick: true, isTouch: true });
    round.advance(FRAME);
    round.advance(FRAME);
    expect(swings).toHaveLength(0);
    expect(round.isSwinging).toBe(true);
    round.steer(-3);
    round.steer(-6);
    round.letGo();
    // Whatever it does after that doesn't count.
    round.steer(LOFT.lift);
    run(round, () => outcomes.length > 0);
    expect(swings).toMatchObject([{ shape: { loft: -6 } }]);
    expect(outcomes).toMatchObject([{ loft: -6 }]);
  });

  it("waits no longer once the finger has gone as far as counts", () => {
    const seconds = [LOFT.lift, LOFT.low, 2].map((loft) => {
      const { round, outcomes } = aboutToGetThere(newRound());
      round.swing({ since: 0, mayFlick: true, isTouch: true });
      round.steer(loft);
      return run(round, () => outcomes.length > 0);
    });
    expect(seconds[0]).toBeLessThan(seconds[2]! - 0.05);
    expect(seconds[1]).toBeLessThan(seconds[2]! - 0.05);
  });

  it("is the usual one again when the finger comes back or is taken away", () => {
    const { round, outcomes } = aboutToGetThere(newRound());
    round.swing({ since: 0, loft: LOFT.low, mayFlick: true, isTouch: true });
    round.steer(3);
    round.steer(null);
    round.letGo();
    run(round, () => outcomes.length > 0);
    expect(outcomes).toMatchObject([{ loft: LOFT.low }]);
  });

  it("goes by the touch alone for when, however long the finger stays", () => {
    const at = [1, 4, 60].map((frames) => {
      const { round, outcomes, swings } = aboutToGetThere(newRound());
      round.swing({ since: 0, mayFlick: true, isTouch: true });
      for (let i = 0; i < frames && !outcomes.length; i++) round.advance(FRAME);
      round.letGo();
      expect(run(round, () => outcomes.length > 0)).toBeLessThan(0.3);
      return swings[0]!.at;
    });
    expect(new Set(at).size).toBe(1);
  });
});

describe("what came of a hit", () => {
  it("is a secret until it can be seen, for the crowd too", () => {
    const { round, outcomes, shown } = newRound();
    swingAt(round);
    run(round, () => outcomes.length > 0);
    expect(shown).toEqual([]);
    const [cheer] = round.picture.script.cues;
    const settled = round.time;
    run(round, () => shown.length > 0);
    expect(round.time - settled).toBeCloseTo(FLIES, 1);
    expect(cheer!.t).toBeCloseTo(round.hitAt! + FLIES, 3);
    expect(shown).toMatchObject([[{ touched: true }, { feet: 295 }]]);
    // There is time to read it, and it is told once.
    expect(run(round, () => round.isOver)).toBeGreaterThan(1.7);
    expect(shown).toHaveLength(1);
  });

  it("is told at once to a tap that asks for the next pitch, once there was something to see", () => {
    const { round, outcomes, shown } = newRound();
    expect(round.skip()).toBe(false);
    swingAt(round);
    run(round, () => outcomes.length > 0);
    expect(round.skip()).toBe(false);
    for (let t = 0; t < 0.7; t += FRAME) round.advance(FRAME);
    expect(round.skip()).toBe(true);
    expect(round.isCutShort).toBe(true);
    expect(shown).toHaveLength(1);
    expect(round.isOver).toBe(false);
    expect(run(round, () => round.isOver)).toBeCloseTo(0.8, 1);
    expect(shown).toHaveLength(1);
  });
});

describe("other pitches or another speed", () => {
  it("are for the pitch that he is getting ready for", () => {
    const { round, asked, thrown } = newRound();
    run(round, () => round.time >= WINDS_UP - 0.2);
    const { time } = round;
    asked.kind = "changeup";
    expect(round.chooseAgain()).toBe(true);
    expect(round.time).toBe(time);
    expect(thrown.map(({ kind }) => kind)).toEqual(["fourSeam", "changeup"]);
  });

  it("are for the next pitch once he winds up", () => {
    const { round, asked, thrown } = newRound();
    run(round, () => round.time >= WINDS_UP);
    asked.kind = "changeup";
    const { picture, time } = round;
    expect(round.chooseAgain()).toBe(false);
    expect([round.picture, round.time]).toEqual([picture, time]);
    expect(thrown).toHaveLength(1);
    run(round, () => round.isOver);
    round.next();
    expect(round.number).toBe(2);
    expect(thrown.at(-1)!.kind).toBe("changeup");
  });

  it("change only the speed when the pitch stays", () => {
    const { round, asked, thrown } = newRound();
    const { picture } = round;
    asked.slower = 1;
    expect(round.chooseAgain()).toBe(true);
    expect(round.picture).toBe(picture);
    expect(thrown).toHaveLength(1);
    run(round, () => round.time > RELEASE);
    expect(round.rate).toBe(1);
    expect(round.isSlowed).toBe(false);
  });
});
