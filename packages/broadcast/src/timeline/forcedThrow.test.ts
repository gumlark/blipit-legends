import { type ArmForm, armFormOf, forcedThrowOf } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { neverWindsUp } from "./pitchingForm";

let physics: Awaited<ReturnType<typeof loadGamePhysics>>;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const nameOf = (form: ArmForm, winds: boolean): string => {
  for (let i = 0; ; i++)
    if (armFormOf(`p${i}`) === form && neverWindsUp(`p${i}`) !== winds) return `p${i}`;
};
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("a throw by muscles and fingers in a pitcher's own movement", () => {
  const forms = ["overhand", "three-quarter", "sidearm", "submarine"] as const;
  const ways = forms.flatMap((form) => [true, false].map((winds) => [form, winds] as const));
  it.each(ways)("comes out of it without a jump: %s, winding up: %s", (form, winds) => {
    const view = startEngineGame().view();
    const starter = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
    const id = nameOf(form, winds);
    const named = JSON.parse(JSON.stringify(view).replaceAll(`"${starter}"`, `"${id}"`)) as State;
    const by = practiceGame(named, 7, physics);
    expect(by.pitcher).toBe(id);
    const forced = forcedThrowOf(id, "fastball");
    const pitch = by.pitch(1, { kind: "fastball", target: { x: 0.4, y: -0.3 }, forced });
    const script = buildPlayScript(pitch.answer({ swing: false }), {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
    const pitcher = script.actors.find(({ role }) => role === "P")!;
    const release = pitcher.forced!.t;
    const { motion } = pitcher.segments.find(({ t0, t1 }) => t0 < release - 0.1 && t1 > release)!;
    expect(motion).toBe(winds ? "pitch_windup" : "pitch_stretch");
    const jointsAt = (t: number): Vec3[] => {
      const { root, scale, pose } = sampleActor(pitcher, t);
      return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
    };
    const frame = 1 / 60;
    for (let t = release - 0.6; t < release + 0.6; t += frame) {
      const [now, then] = [jointsAt(t), jointsAt(t + frame)];
      const most = Math.max(...now.map((at, i) => apart(at, then[i]!)));
      const off = t - release;
      expect(most / frame, `${off.toFixed(2)} s from letting go`).toBeLessThan(
        Math.abs(off) < 0.1 ? 45 : 25,
      );
    }
  });
});
