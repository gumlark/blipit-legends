import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { dot, normalize, rotate, sub } from "@blipit/scene3d/motion/vec";
import { handTurn, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { segmentAt } from "./games.testHelper";

/** Fewer degrees than this between the pocket and where the ball comes from is a glove held open to it. */
const OPEN = 55;
/** Beyond this a ball would come through the edge or the back of the leather. */
const SHUT = 75;

/** Seen in recordings: balls went into gloves through the edge or the back of the hand. */
it("the pocket looks at the ball when it comes into the glove", async () => {
  const game = startEngineGame(21, {}, await loadGameEngine());
  const events = new Map<number, PlayEvent>();
  game.playOut(() =>
    (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
  );
  const movement = currentMovement();
  const wrong: string[] = [];
  let [catches, open] = [0, 0];
  for (const event of events.values()) {
    if (event.kind !== "pitch") continue;
    await takeTurn();
    const script = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
    script.ball.forEach((part, i) => {
      const flight = script.ball[i - 1];
      if (part.kind !== "held" || part.hand !== "glove" || flight?.kind !== "flight") return;
      const track = script.actors.find(({ role }) => role === part.by);
      const [before, at] = [0.03, 0.001].map((early) => sampleBall(script, part.t0 - early));
      if (!track || !before || !at || part.t0 > script.duration) return;
      // Picked up where it lies: it comes from nowhere.
      if (before.every((v, k) => Math.abs(v - at[k]) < 0.002)) return;
      const palm = rotate(handTurn(track, part.t0, "glove"), [0, 1, 0]);
      const degrees =
        (Math.acos(dot(palm, normalize(sub(before as Vec3, at as Vec3)))) * 180) / Math.PI;
      const { motion } = segmentAt(track, part.t0);
      catches += 1;
      if (degrees < OPEN) open += 1;
      if (degrees > SHUT) wrong.push(`#${event.seq} ${part.by} ${motion} ${degrees.toFixed(0)}`);
    });
  }
  expect(catches).toBeGreaterThan(200);
  expect(wrong).toEqual([]);
  expect(open / catches).toBeGreaterThan(0.97);
}, 60_000);
