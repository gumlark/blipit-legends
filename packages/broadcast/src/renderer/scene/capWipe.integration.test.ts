import type { CharacterLibrary } from "@blipit/scene3d/renderer/types";
import { looseGear } from "@blipit/scene3d/timeline/headgear";
import { Group, type Object3D, PerspectiveCamera } from "three";
import { expect, it } from "vitest";

import { handPitch } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import { wipeForehead } from "../../timeline/waiting";
import { ActorPool } from "./ActorPool";

it.each([true, false])(
  "draws only the loose cap in either direction (tucking supported %s)",
  (tucks) => {
    const script = buildPlayScript(handPitch(), { stage: null, pacing: "realistic" });
    const pitcher = script.actors.find(({ role }) => role === "P")!;
    const wiping = wipeForehead([
      {
        ...pitcher,
        headgear: undefined,
        path: [{ t: 0, at: [0, -18.4], yaw: 0 }],
        reaches: [],
        visible: [0, 4.1],
        segments: [{ motion: "cap_wipe", t0: 0, t1: 4.1, offset: 0, params: { side: "R" } }],
      },
    ])[0]!;
    const taken = wiping.headgear!.taken!;
    const on = wiping.headgear!.on!;
    const alone = { ...script, actors: [wiping] };
    const look = { primary: "#123456", secondary: "#ffffff", home: true, abbreviation: "ABC" };
    const root = new Group();
    const heads = new Map<Object3D, string>();
    const library: CharacterLibrary = {
      create: ({ head }) => {
        const object = new Group();
        heads.set(object, head);
        return {
          object,
          scale: 1,
          setCapLifted: tucks
            ? (up) => {
                heads.set(object, up ? "tucked" : head);
              }
            : undefined,
          setDistance() {},
          applyPose() {},
          setBat() {},
          dispose() {},
        };
      },
      async welcome() {},
      dispose() {},
    };
    const pool = new ActorPool(root, library, [look, look]);
    const camera = new PerspectiveCamera(60, 1.78, 0.3, 900);
    camera.position.set(0, 3, 20);
    camera.lookAt(0, 1, -18.4);
    camera.updateMatrixWorld();
    while (pool.prepare(alone));
    const close = tucks ? "tucked" : "none";
    const frames = [
      [taken - 0.01, "cap"],
      [taken, close],
      [taken + 0.2, close],
      [taken + 0.4, "none"],
      [taken + 0.6, "none"],
      [on - 0.6, "none"],
      [on - 0.4, "none"],
      [on - 0.2, close],
      [on - 0.001, close],
      [on, "cap"],
    ] as const;
    for (const [time, head] of [...frames, ...[...frames].reverse()]) {
      pool.update(alone, time, camera);
      expect(
        root.children.filter((o) => o.visible).map((o) => heads.get(o)),
        `time ${time}`,
      ).toEqual([head]);
      expect(Boolean(looseGear(wiping, time))).toBe(head !== "cap");
    }
    // A cap tumbling away on a pitch must still uncover the head immediately.
    const lost = { ...wiping, headgear: { thrown: { t: taken } } };
    pool.update({ ...alone, actors: [lost] }, taken, camera);
    expect(root.children.filter((o) => o.visible).map((o) => heads.get(o))).toEqual(["none"]);
    expect(root.children).toHaveLength(2);
    pool.dispose();
  },
);
