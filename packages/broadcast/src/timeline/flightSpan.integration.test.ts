import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { highFly, hit } from "./flightSpan.testHelper";

it.each([390 / 844, 16 / 9])(
  "keeps the flight and the two-out run together without a recorded track, aspect %s",
  (aspect) => {
    const script = highFly([hit], true);
    const runner = script.actors.find((a) => a.role === "runner_1")!;
    const [wide, chase] = script.shots;
    expect(wide).toMatchObject({ kind: "outfield_track", subject: "ball", includeRunners: true });
    expect(chase).toMatchObject({ kind: "outfield_high", subject: "CF", t: 3.4 });
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    const rig = new CameraRig(camera);
    for (let t = wide.t; t < chase.t; t += 1 / 30) {
      rig.update({ script, time: t, replaying: false }, "auto", 1 / 30);
      camera.updateMatrixWorld();
      const [x, z] = sampleRoot(runner, t).at;
      for (const point of [new Vector3(...sampleBall(script, t)!), new Vector3(x, 1, z)]) {
        const p = point.project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
      }
    }
  },
);
