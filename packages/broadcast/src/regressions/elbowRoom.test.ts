import { FIRST } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";
import { holdsRunner, stageAfter } from "../timeline/stage";
import { distance, isShown, label, segmentAt } from "./games.testHelper";

/*
 * Reported: a hitter with a double stood inside the second baseman. The engine sends whoever covers
 * a bag to the middle of it, where the runner goes as well.
 */

const FIELDERS = /^(?:P|C|1B|2B|3B|SS)$/;
const RUNNERS = /^(?:batter|runner_\d)$/;
/** Reaching for the ball, for a runner or for the bag, people do get this close. */
const REACHES = new Set<MotionName>([
  "field_stretch_first",
  "field_target",
  "field_tag",
  "field_pivot",
]);
/** Metres from middle to middle within which one body is in the other. */
const INSIDE = 0.5;
const STEP = 0.05;

interface Meeting {
  where: string;
  seconds: number;
}

const GAMES = [6, 37];
const meetings: Meeting[] = [];
/** Degrees the first baseman who held a runner turns on his way after a hit. */
const turns: { where: string; degrees: number }[] = [];
const holding: { where: string; toRunner: number; toBag: number }[] = [];

const meet = (script: PlayScript, runner: ActorTrack, fielder: ActorTrack): Meeting[] => {
  let seconds = 0;
  let first = 0;
  for (let t = 0; t < script.duration; t += STEP) {
    if (!isShown(runner, t) || !isShown(fielder, t)) continue;
    if (REACHES.has(segmentAt(fielder, t).motion)) continue;
    if (distance(sampleRoot(runner, t).at, sampleRoot(fielder, t).at) >= INSIDE) continue;
    if (!seconds) first = t;
    seconds += STEP;
  }
  const where = `${label(script, runner.role, first)} and ${fielder.role}`;
  return seconds ? [{ where, seconds }] : [];
};

beforeAll(async () => {
  for (const seed of GAMES) {
    const game = startEngineGame(seed);
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    let stage: Stage | null = null;
    for (const event of [...all.values()].sort((a, b) => a.seq - b.seq)) {
      await takeTurn();
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      stage = stageAfter(script);
      // A pickoff is a tag from start to finish.
      if (event.kind === "pickoff") continue;
      const runners = script.actors.filter(({ role }) => RUNNERS.test(role));
      const fielders = script.actors.filter(({ role }) => FIELDERS.test(role));
      meetings.push(...runners.flatMap((r) => fielders.flatMap((f) => meet(script, r, f))));

      const [runner, first] = ["runner_1", "1B"].map((who) =>
        script.actors.find(({ role }) => role === who),
      );
      if (event.kind !== "pitch" || !holdsRunner(event.before) || !runner || !first) continue;
      const t = (script.thrownAt ?? 0) - 1.4;
      const at = sampleRoot(first, t).at;
      holding.push({
        where: label(script, "1B", t),
        toRunner: distance(at, sampleRoot(runner, t).at),
        toBag: distance(at, FIRST),
      });
      if (!script.hit) continue;
      const contact = script.thrownAt!;
      let degrees = 0;
      for (let s = contact + 0.2; s < contact + 1.6; s += STEP) {
        const [from, to] = [s, s + STEP].map((when) => sampleRoot(first, when).yaw);
        degrees += (Math.atan2(Math.sin(to - from), Math.cos(to - from)) * 180) / Math.PI;
      }
      turns.push({ where: label(script, "1B", contact), degrees: Math.abs(degrees) });
    }
  }
}, 300_000);

it("no runner stands in the same place as a fielder", () => {
  expect(meetings.filter(({ seconds }) => seconds > 0.6)).toEqual([]);
});

it("runners hardly ever brush past anybody in the field", () => {
  // It was more than twenty times a game.
  expect(meetings.length / GAMES.length, JSON.stringify(meetings)).toBeLessThan(6);
});

it("a first baseman who holds a runner does so at the bag, not beside the lead", () => {
  expect(holding.length).toBeGreaterThan(20);
  expect(holding.filter(({ toRunner, toBag }) => toRunner < 1.5 || toBag > 1.2)).toEqual([]);
});

it("and goes from there to the play without spinning round", () => {
  expect(turns.length).toBeGreaterThan(8);
  expect(turns.filter(({ degrees }) => degrees > 230)).toEqual([]);
});
