import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { describe, expect, it } from "vitest";

import { AT_POLE } from "@test/helpers/foulPole";
import { recordedPlay } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

describe("a ball off a foul pole", () => {
  // The saved plays, in this order.
  it.each([
    ["steel", "right", 0],
    ["steel", "left", 1],
    ["screen", "right", 2],
    ["screen", "left", 3],
  ] as const)(
    "off the %s of the %s pole is a home run that lies where it fell",
    async (part, side, index) => {
      const event = (await recordedPlay("off-the-pole"))[index]!;
      if (event.kind !== "pitch" || !event.recorded?.path) throw Error("No home run saved");
      expect(event.result).toBe("homerun");
      const { path } = event.recorded;
      expect(path.leaves!.how).toBe("fence");
      const script = buildPlayScript(event, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement()!,
      });
      const pole = script.onPole!;
      expect(pole.part).toBe(part);
      expect(Math.sign(pole.at[0])).toBe(side === "right" ? 1 : -1);
      expect(pole.speed).toBeGreaterThan(5);
      expect(pole.speed).toBeLessThan(AT_POLE.speed);
      expect(pole.t).toBeCloseTo(contactOf(script)! + path.leaves!.tick / TICKS, 1);
      const heard = script.cues.filter((c) => c.kind === "sound" && c.sound.startsWith("pole"));
      expect(heard.map(({ t }) => t)).toEqual(part === "steel" ? [pole.t, pole.t] : [pole.t]);
      expect(script.revealAt - pole.t).toBeGreaterThan(0.48);
      const end = script.ball.at(-1)!;
      expect(end.kind).toBe("dead");
      // Back on the field, and nothing sinks into the grass.
      const [x, y, z] = sampleBall(script, end.t0 + 1)!;
      expect(y).toBeGreaterThan(0);
      expect(distanceToWall(x, z)).toBeGreaterThan(0);
    },
  );
});
