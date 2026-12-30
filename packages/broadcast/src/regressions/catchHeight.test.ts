import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { dot } from "@blipit/scene3d/motion/vec";
import { sampleActor, toLocal } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { label, segmentAt } from "./games.testHelper";

/*
 * Balls at the chest used to be caught with the glove held over the head and then pulled down to
 * them, so the wrist flipped over. On the run the glove also stayed where the ball had been.
 */

/** Set to look at other games than usual, as in the other broadcast tests. */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
const CATCHES = new Set(["field_catch_high", "field_catch_chest", "field_catch_run"]);
/** Metres a movement may hold the pocket above the ball before the arm reaches for it. */
const ABOVE = 0.5;
/** Degrees a glove turns from one picture to the next, at most. */
const FASTEST = 45;

const degrees = (a: Vec3, b: Vec3): number => (Math.acos(Math.min(1, dot(a, b))) * 180) / Math.PI;

it("holds the glove at the height of the ball, and never flips it over", async () => {
  const catches: { where: string; motion: string; above: number; quickest: number }[] = [];
  /** Reaches with the ball already in the glove, for a runner who is right there. */
  const tags: typeof catches = [];
  for (const seed of [10, 11, 13, 14, 15].map((game) => game + OTHER_GAMES)) {
    const game = startEngineGame(seed, {}, await loadGameEngine());
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    for (const event of all.values()) {
      if (event.kind !== "pitch" || event.outcome !== "in_play") continue;
      await takeTurn();
      const script = buildPlayScript(event, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement,
      });
      for (const actor of script.actors) {
        const [palm, dir] =
          actor.throws === "R"
            ? (["palmL", "handDirL"] as const)
            : (["palmR", "handDirR"] as const);
        for (const { hand, target, t } of actor.reaches) {
          const { motion } = segmentAt(actor, t);
          if (hand !== "glove" || !target || !CATCHES.has(motion) || t < script.thrownAt!) continue;
          const bare = sampleActor({ ...actor, reaches: [] }, t);
          const pocket = ballPoint(bare.pose, "glove", actor.throws);
          let quickest = 0;
          for (let frame = -15; frame < 15; frame += 1) {
            const before = sampleActor(actor, t + frame / 60).pose;
            const after = sampleActor(actor, t + (frame + 1) / 60).pose;
            const turns = [palm, dir].map((key) => degrees(before[key], after[key]));
            quickest = Math.max(quickest, ...turns);
          }
          const caught = script.ball.some(
            (part) =>
              part.kind === "held" &&
              part.by === actor.role &&
              part.hand === "glove" &&
              part.t0 < t - 0.05 &&
              part.t1 > t,
          );
          (caught ? tags : catches).push({
            where: `seed ${seed} ${label(script, actor.role, t)}`,
            motion,
            above: pocket[1] - toLocal(bare.root, bare.scale, target)[1],
            quickest,
          });
        }
      }
    }
  }
  const how = (motion: string) => catches.filter((one) => one.motion === motion).length;
  expect(how("field_catch_high")).toBeGreaterThan(20);
  expect(how("field_catch_chest")).toBeGreaterThan(5);
  expect(how("field_catch_run")).toBeGreaterThan(2);
  expect(catches.filter(({ above }) => above > ABOVE)).toEqual([]);
  expect([...catches, ...tags].filter(({ quickest }) => quickest > FASTEST)).toEqual([]);
}, 240_000);
