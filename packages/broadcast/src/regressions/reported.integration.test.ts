import { FIRST } from "@blipit/scene3d/field/geometry";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { playUntil } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { distance, ending, filmGame, isShown, label } from "./games.testHelper";
import { filmOnly } from "./only.testHelper";

/** Reported: a walked batter was never shown walking, and at Fast stopped 20 metres short. */
it.each(["realistic", "brisk", "fast"] as const)(
  "walks end at first base, %s",
  async (pacing) => {
    const walks = { wanted: ending("walk"), count: 3 };
    const scripts = playUntil(42, walks).flatMap((events) =>
      filmOnly(events, ending("walk"), pacing),
    );
    const ends = scripts.map((script) => {
      const batter = script.actors.find(({ role }) => role === "batter")!;
      return distance(sampleRoot(batter, script.duration).at, FIRST);
    });
    expect(ends.length).toBeGreaterThan(2);
    expect(Math.max(...ends)).toBeLessThan(3);
  },
  300_000,
);

/** Seconds a picture of a hit may go without anybody in it. The reported triple went 4.3. */
const DESERTED = 1.4;
const HEIGHTS = [0.9, 1.6];

/** Reported: only grass, wall and seats while a long hit is in the air. */
it.each([
  ["upright", 0.46],
  ["wide", 1.78],
])(
  "somebody is in the picture on every hit inside the park, %s",
  async (_, aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const problems: string[] = [];
    let hits = 0;
    for (const script of filmGame(11)) {
      const { event } = script;
      if (event.kind !== "pitch" || event.outcome !== "in_play" || event.result === "homerun")
        continue;
      hits++;
      await takeTurn();
      const rig = new CameraRig(camera);
      const contact = script.cues.find((c) => c.kind === "sound" && c.sound.startsWith("bat_"))!.t;
      let since = contact;
      for (let time = contact; time < script.revealAt; time += 0.1) {
        rig.update({ script, time, replaying: false }, "auto", 0.1);
        camera.updateMatrixWorld();
        const seen = script.actors.some((actor) => {
          if (!isShown(actor, time)) return false;
          const [x, z] = sampleRoot(actor, time).at;
          return HEIGHTS.some((y) => {
            const at = new Vector3(x, y, z).project(camera);
            return Math.max(Math.abs(at.x), Math.abs(at.y)) < 1 && at.z < 1;
          });
        });
        if (seen) since = time;
        else if (time - since > DESERTED) {
          problems.push(label(script, event.result ?? "", time));
          break;
        }
      }
    }
    expect(hits).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  },
  300_000,
);
