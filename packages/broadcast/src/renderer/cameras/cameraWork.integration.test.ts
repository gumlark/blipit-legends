import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { handPitch, handState, withRunners } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import type { PlayScript } from "../../timeline/playScript";

const DT = 1 / 30;

const film = (...play: Parameters<typeof handPitch>): PlayScript =>
  buildPlayScript(handPitch(...play), { stage: null, pacing: "realistic" });

it.each([
  ["upright", 0.46],
  ["wide", 1.78],
])("keeps a low ball in the picture while the play is on (%s)", (_, aspect) => {
  const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
  const rig = new CameraRig(camera);
  const before = withRunners(handState(), [true, false, false]);
  const results = ["single", "double", "triple", "ground_out", "fly_out", "line_out"] as const;
  let looked = 0;
  for (const result of results) {
    const script = film({ before, result });
    for (let time = 0; time < script.revealAt; time += DT) {
      rig.update({ script, time, replaying: false }, "auto", DT);
      camera.updateMatrixWorld();
      const shot = script.shots.filter(({ t }) => t <= time).at(-1);
      const ball = shot?.subject === "ball" && sampleBall(script, time);
      if (!ball || ball[1] > 6) continue;
      looked++;
      const seen = new Vector3(...ball).project(camera);
      const label = `${result}, ${shot.kind} at ${time.toFixed(1)}`;
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), label).toBeLessThan(1);
    }
  }
  expect(looked).toBeGreaterThan(200);
});

/** Pitches fouled into the seats, where the camera stays to look: off a right- and a left-hander. */
const INTO_THE_SEATS = [
  [0, 9],
  [0, 55],
  [0, 64],
  [2, 22],
  [2, 31],
  [2, 83],
] as const;

describe("a foul ball in the seats", () => {
  const fouls = INTO_THE_SEATS.map(([batter, seq]) => {
    const before = handState({ pitchKey: seq - 1, batterIndex: [batter, 0] });
    return film({ before, outcome: "foul" });
  });

  it.each(["auto", "behind_pitcher"] as const)(
    "has the camera close in on the fans who get it (%s)",
    (chosen) => {
      for (const script of fouls) {
        const landed = script.ball.find((s) => s.kind === "dead")!;
        const cut = script.shots.find((shot) => shot.t > landed.t0)!;
        expect(landed.at[1]).toBeGreaterThan(1);
        expect(cut.t).toBeGreaterThan(landed.t0 + 2);
        const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
        const rig = new CameraRig(camera);
        for (let time = landed.t0 - 2; time < cut.t - 0.5; time += DT)
          rig.update({ script, time, replaying: false }, chosen, DT);
        camera.updateMatrixWorld();
        const at = new Vector3(...landed.at);
        const metres = camera.position.distanceTo(at);
        // Metres of the stands from the top of the picture to the bottom.
        expect(2 * metres * Math.tan((camera.fov * Math.PI) / 360)).toBeLessThan(7);
        const seen = at.project(camera);
        expect(Math.hypot(seen.x, seen.y)).toBeLessThan(0.3);
      }
    },
  );
});
