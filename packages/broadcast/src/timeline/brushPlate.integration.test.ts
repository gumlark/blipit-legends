import { UMPIRE_SPOTS } from "@blipit/scene3d/field/geometry";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { filmWhere } from "../regressions/games.testHelper";
import { buildPlayScript } from "./buildScript";
import { plateDirt } from "./chalkWear";
import type { PlayScript } from "./playScript";
import { stageAfter } from "./stage";

const umpireOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "ump_plate")!;

/** When the pitch is on its way, or on a throw to a base long after he is back. */
const throwsAt = ({ thrownAt, brushed }: PlayScript): number => thrownAt ?? brushed!.until + 9;

let events: PlayEvent[];
/** The plays before which the plate is due, in the breaks and in the middle of an inning. */
const breaks: PlayScript[] = [];
const midInning: PlayScript[] = [];
const brushed = () => [...breaks, ...midInning];
const isDue = ({ before }: PlayEvent) => plateDirt(before).due;
const startsHalf = ({ before }: PlayEvent) =>
  before.outs === 0 &&
  !before.baseLayout.some(Boolean) &&
  !before.inningRuns[before.atBat]?.[before.inning - 1];

beforeAll(async () => {
  events = await playEngineGame(15);
});
// Two innings a step, so that no step is long on a slow computer.
for (const from of [1, 3, 5, 7, 9])
  beforeAll(() => {
    const isNow = ({ inning }: PlayEvent) => inning === from || inning === from + 1;
    for (const script of filmWhere(events, (event) => isNow(event) && isDue(event)))
      (startsHalf(script.event) ? breaks : midInning).push(script);
  });

// A change to the number of scoring plays can leave too few dirty plates
// between batters. Keep all of game 15 and add the mid-inning brushes in 17.
let other: PlayEvent[];
beforeAll(async () => {
  other = await playEngineGame(17);
});
// Keep the previous play available for staging. Include extra innings
// in the last group, and never build the pictures in the simulation hook.
for (const from of [1, 3, 5, 7, 9])
  beforeAll(() => {
    const isNow = ({ inning }: PlayEvent) => inning >= from && (from === 9 || inning < from + 2);
    midInning.push(
      ...filmWhere(other, (event) => isNow(event) && !startsHalf(event) && isDue(event)),
    );
  });

describe("the plate umpire brushes home plate", () => {
  it("before each half inning after the first, and during one once it is too dirty", () => {
    expect(breaks.length).toBeGreaterThan(14);
    expect(midInning.length).toBeGreaterThan(10);
    // Not while a pitcher is changed: then before the first pitch after it.
    for (const { event, brushed: brush } of [...breaks, ...midInning])
      expect(Boolean(brush), `#${event.seq}`).toBe(event.kind !== "pitching_change");
  });

  it("and leaves it alone otherwise", () => {
    const some = events.filter((event, i) => !isDue(event) && i % 25 === 0);
    const scripts = filmWhere(events, (event) => some.includes(event));
    expect(scripts.length).toBeGreaterThan(5);
    for (const script of scripts) expect(script.brushed).toBeUndefined();
  });

  it("so that nobody bats over a brown plate", () => {
    for (const event of events) {
      if (event.kind !== "pitch") continue;
      const { due, amount } = plateDirt(event.before);
      expect(due ? 0 : amount, `#${event.seq}`).toBeLessThan(0.5);
    }
  });

  it("with a stroke to be heard for each one that is seen", () => {
    for (const { brushed: brush, cues } of [breaks[0], ...midInning.slice(0, 4)]) {
      if (!brush) continue;
      const strokes = cues.flatMap((cue) =>
        cue.kind === "sound" && cue.sound === "plate_brush" ? [cue.t] : [],
      );
      expect(strokes).toHaveLength(6);
      expect(strokes[0]).toBeCloseTo(brush.from);
      expect(strokes.at(-1)).toBeLessThan(brush.until);
    }
  });

  it("without holding up the game", () => {
    // He is done long before the hitter is ready.
    for (const { brushed: brush, thrownAt } of midInning)
      if (brush && thrownAt) expect(brush.until).toBeLessThan(thrownAt - 6);
  });

  it("from in front of it, with his back to the field, and is at his post again long before the pitch", () => {
    for (const script of brushed().filter((one) => one.brushed)) {
      const track = umpireOf(script);
      const { from, until } = script.brushed!;
      for (const t of [from, until]) {
        const { at, yaw } = sampleRoot(track, t);
        expect(Math.hypot(at[0], at[1] + 0.63)).toBeLessThan(0.2);
        expect(Math.cos(yaw)).toBeGreaterThan(0.98);
      }
      const back = sampleRoot(track, throwsAt(script) - 2);
      const [x, z] = UMPIRE_SPOTS.plate;
      expect(Math.hypot(back.at[0] - x, back.at[1] - z)).toBeLessThan(0.1);
      expect(Math.cos(back.yaw), `#${script.event.seq} ${script.event.kind}`).toBeLessThan(-0.98);
    }
  });

  it("without walking into anybody, and out of the way of the ball", () => {
    for (const script of [...midInning, ...breaks.slice(0, 5)].filter((one) => one.brushed)) {
      const track = umpireOf(script);
      const onField = script.actors.filter(
        (other) => other !== track && !/^(bench|pen)_/.test(other.role),
      );
      for (let t = 0; t < script.brushed!.until + 6; t += 0.05) {
        const me = sampleRoot(track, t).at;
        for (const other of onField) {
          if (t < other.visible[0] || t > other.visible[1]) continue;
          const { at } = sampleRoot(other, t);
          const apart = Math.hypot(at[0] - me[0], at[1] - me[1]);
          expect(apart, `${other.role} at ${t.toFixed(1)}`).toBeGreaterThan(0.75);
        }
        const flies = script.ball.some(
          ({ kind, t0, t1 }) => kind === "flight" && t >= t0 && t < t1,
        );
        const ball = flies && sampleBall(script, t);
        if (ball && ball[1] < 2.2)
          expect(
            Math.hypot(ball[0] - me[0], ball[2] - me[1]),
            `ball at ${t.toFixed(1)}`,
          ).toBeGreaterThan(0.7);
      }
    }
  });

  it("out of sight when the wait is cut short", () => {
    for (const script of [breaks[0], midInning.find((one) => one.brushed)!]) {
      const game = events.includes(script.event) ? events : other;
      const before = buildPlayScript(game[game.indexOf(script.event) - 1], {
        stage: null,
        pacing: "fast",
      });
      const fast = buildPlayScript(script.event, { stage: stageAfter(before), pacing: "fast" });
      expect(fast.brushed).toBeUndefined();
    }
  });

  it("in the picture from the side on which the hitter doesn't stand", () => {
    const seen = brushed().filter(({ shots, brushed: brush }) => {
      const on = brush && shots.findLast(({ t }) => t <= brush.from);
      return on && /^(first|third)_base_side$/.test(on.kind);
    });
    expect(seen.length).toBeGreaterThan(0);
    for (const { shots, brushed: brush } of seen) {
      const next = shots.find(({ t }) => t > brush!.from)!;
      expect(next.t).toBeGreaterThan(brush!.until);
    }
  });
});
