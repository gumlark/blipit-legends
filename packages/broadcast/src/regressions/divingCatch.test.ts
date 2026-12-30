import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { getMotionInfo, sampleMotion } from "@blipit/scene3d/motion";
import { dot, normalize, sub } from "@blipit/scene3d/motion/vec";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { label, segmentAt } from "./games.testHelper";

/*
 * Reported: on a diving catch the ball went into the top of the glove. Its back was to the ball.
 */

/** Set to look at other games than usual, as in the other broadcast tests. */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
/** Degrees from the palm to where the ball comes from. A pocket lies a little inside of the palm. */
const degrees = (palm: Vec3, ball: Vec3): number =>
  (Math.acos(Math.min(1, dot(normalize(palm), normalize(ball)))) * 180) / Math.PI;
const MOST = 75;
/** Where a forearm turns no farther: the pocket is edge on, but never has its back to the ball. */
const FARTHEST = 100;

/** Degrees the palm turns from one picture to the next, at most; some movements alone turn it 30. */
const FASTEST = 38;

it("turns the pocket to the ball on every dive in a game, and never flips it over", async () => {
  const dives: { where: string; off: number; quickest: number }[] = [];
  // About one a game: on until there are enough.
  for (let seed = 1 + OTHER_GAMES; seed < 31 + OTHER_GAMES && dives.length < 8; seed++) {
    const game = startEngineGame(seed, {}, await loadGameEngine());
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    for (const event of all.values()) {
      if (event.kind !== "pitch" || event.outcome !== "in_play") continue;
      // Drawing every play of ten games is slow, and only these can have a dive.
      const steps = event.recorded?.steps ?? [];
      if (!steps.some((step) => "effort" in step && step.effort === "dive")) continue;
      await takeTurn();
      const script = buildPlayScript(event, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement,
      });
      script.ball.forEach((part, i) => {
        if (part.kind !== "held" || script.ball[i - 1]?.kind !== "flight") return;
        const actor = script.actors.find(({ role }) => role === part.by)!;
        if (part.hand !== "glove") return;
        if (segmentAt(actor, part.t0).motion !== "field_dive") return;
        const palmAt = (t: number): Vec3 => {
          const { pose, root } = sampleActor(actor, t);
          const palm = actor.throws === "R" ? pose.palmL : pose.palmR;
          return sub(toWorld(root, 1, palm), toWorld(root, 1, [0, 0, 0]));
        };
        const turns = Array.from({ length: 48 }, (_, i) => {
          const t = part.t0 - 0.4 + i / 60;
          return degrees(palmAt(t), palmAt(t + 1 / 60));
        });
        const [near, far] = [0.002, 0.03].map((ago) => sampleBall(script, part.t0 - ago)!);
        dives.push({
          where: label(script, actor.role, part.t0),
          off: degrees(palmAt(part.t0), sub(far, near)),
          quickest: Math.max(...turns),
        });
      });
    }
  }
  expect(dives.length).toBeGreaterThanOrEqual(3);
  expect(dives.filter(({ off }) => off > FARTHEST)).toEqual([]);
  expect(dives.filter(({ off }) => off <= MOST).length).toBeGreaterThan(dives.length / 2);
  expect(dives.filter(({ quickest }) => quickest > FASTEST)).toEqual([]);
}, 120_000);

it("turns it on a dive to the backhand, with either hand", () => {
  const catchAt = getMotionInfo("field_dive").markers.catch!;
  for (const side of ["R", "L"] as const) {
    const out = side === "R" ? -1.5 : 1.5;
    const pose = sampleMotion("field_dive", catchAt, { side, target: [out, 0.35, 0.3] });
    expect(degrees(side === "R" ? pose.palmL : pose.palmR, [0, 0.4, 0.9])).toBeLessThan(MOST);
  }
});
