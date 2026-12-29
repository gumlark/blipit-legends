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

it("turns the pocket to the ball on every dive in a game", async () => {
  const dives: { where: string; off: number }[] = [];
  for (const seed of [5, 6, 7, 12].map((game) => game + OTHER_GAMES)) {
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
      script.ball.forEach((part, i) => {
        if (part.kind !== "held" || script.ball[i - 1]?.kind !== "flight") return;
        const actor = script.actors.find(({ role }) => role === part.by)!;
        if (part.hand !== "glove") return;
        if (segmentAt(actor, part.t0).motion !== "field_dive") return;
        const { pose, root } = sampleActor(actor, part.t0)!;
        const palm = actor.throws === "R" ? pose.palmL : pose.palmR;
        const [near, far] = [0.002, 0.03].map((ago) => sampleBall(script, part.t0 - ago)!);
        const facing = sub(toWorld(root, 1, palm), toWorld(root, 1, [0, 0, 0]));
        dives.push({
          where: label(script, actor.role, part.t0),
          off: degrees(facing, sub(far, near)),
        });
      });
    }
  }
  expect(dives.length).toBeGreaterThanOrEqual(3);
  expect(dives.filter(({ off }) => off > MOST)).toEqual([]);
}, 60_000);

it("turns it on a dive to the backhand, with either hand", () => {
  const catchAt = getMotionInfo("field_dive").markers.catch!;
  for (const side of ["R", "L"] as const) {
    const out = side === "R" ? -1.5 : 1.5;
    const pose = sampleMotion("field_dive", catchAt, { side, target: [out, 0.35, 0.3] });
    expect(degrees(side === "R" ? pose.palmL : pose.palmR, [0, 0.4, 0.9])).toBeLessThan(MOST);
  }
});
