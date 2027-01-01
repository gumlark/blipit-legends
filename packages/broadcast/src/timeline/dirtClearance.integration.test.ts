import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedOnCurrentBases } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";

// A knee center above the dirt still left up to 74 mm of fabric below it.
// Use actual vertices on the same two detail levels as the seat review.
it.each(["near", "far"] as const)(
  "keeps both uniforms clear of the dirt on the %s mesh",
  async (level) => {
    const body = new BodyCheck(await loadParts(level));
    for (const name of ["riverside-70", "8-32"] as const) {
      const e = (await recordedOnCurrentBases(name)).findLast((x) => x.kind === "pitch");
      if (!e || e.kind !== "pitch") throw Error("Missing recorded play");
      const script = buildPlayScript(e, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement,
      });
      const sliding = name === "riverside-70";
      const actor = script.actors.find(
        (a) => a.playerId === (sliding ? e.before.baseRunnerIds[0] : "A2"),
      )!;
      const motion = actor.segments.find(
        (s) => s.motion === (sliding ? "slide_hook" : "field_dive"),
      )!;
      const surface = (t: number) => {
        const { pose, scale } = sampleActor(actor, t);
        const { pants, left, right } = body.ground(pose, actor.physique);
        return { pants: pants * scale, cleat: Math.min(left, right) * scale };
      };
      let cloth = Infinity,
        cleat = Infinity;
      for (let i = 0; i / 60 <= motion.t1 - motion.t0 + 0.35; i++) {
        const low = surface(motion.t0 + i / 60);
        cloth = Math.min(cloth, low.pants);
        cleat = Math.min(cleat, low.cleat);
      }
      expect(cloth, name).toBeGreaterThanOrEqual(0);
      expect(cloth, name).toBeLessThan(0.025);
      // The ends of the studs can bite into the dirt, the boot cannot.
      expect(cleat, name).toBeGreaterThan(-0.01);
      if (sliding) {
        const cue = script.cues.find((c) => c.kind === "sound" && c.sound === "slide")!;
        expect(surface(cue.t).pants).toBeLessThan(0.02);
      }
    }
  },
);
