import { type ArmForm, armFormOf, forcedThrowOf, type PitchKind } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { styleOf } from "@blipit/scene3d/timeline/cosmetic";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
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

const nameOf = (
  form: ArmForm,
  winds: boolean,
  suits: (style: number) => boolean = () => true,
): string => {
  for (let i = 0; ; i++) {
    const id = `p${i}`;
    if (armFormOf(id) === form && neverWindsUp(id) !== winds && suits(styleOf(id))) return id;
  }
};
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Body = NonNullable<State["playerOverrides"][0][string]["physical"]>;

describe("a throw by muscles and fingers in a pitcher's own movement", () => {
  const forms = ["overhand", "three-quarter", "sidearm", "submarine"] as const;
  const kinds = ["fastball", "sinker", "cutter", "slider", "curveball", "changeup", "splitter"] as const; // prettier-ignore
  const ways = forms.flatMap((form) => [
    ...kinds.map((kind) => [form, kind, true] as const),
    [form, "fastball", false] as const,
  ]);
  /** What somebody throws follows from his name, so one is looked for who throws this. */
  const gameOf = (id: string, kind: PitchKind, physical?: Body) => {
    const view = startEngineGame().view();
    const starter = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
    const named = JSON.parse(JSON.stringify(view).replaceAll(`"${starter}"`, `"${id}"`)) as State;
    const [visitors, hosts] = named.playerOverrides;
    for (let i = 0; ; i++) {
      const own = {
        ...hosts,
        [id]: { ...hosts[id], nickname: `Pitcher ${i}`, ...(physical && { physical }) },
      };
      const by = practiceGame({ ...named, playerOverrides: [visitors, own] }, 7, physics);
      if (by.kinds.includes(kind)) return by;
    }
  };
  const planned = (id: string, kind: PitchKind, physical?: Body) => {
    const target = { x: 0.4, y: -0.3 };
    const by = gameOf(id, kind, physical);
    expect(by.pitcher).toBe(id);
    const pitch = by.pitch(1, { kind, target, forced: forcedThrowOf(id, kind) });
    return buildPlayScript(pitch.answer({ swing: false }), {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
  };
  const pitcherIn = ({ actors }: ReturnType<typeof planned>) =>
    actors.find(({ role }) => role === "P")!;
  const shownBy = (id: string, kind: PitchKind) => pitcherIn(planned(id, kind));
  it.each(ways)("comes out of it without a jump: %s, %s, winding up: %s", (form, kind, winds) => {
    const id = nameOf(form, winds);
    const pitcher = shownBy(id, kind);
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

  const bodies = [
    { heightCm: 173, weightKg: 72, bulk: -0.6, softness: 0 },
    { heightCm: 188, weightKg: 118, bulk: 0.8, softness: 0.7 },
    { heightCm: 201, weightKg: 100, bulk: 0, softness: 0.2 },
  ].flatMap((body, i) =>
    forms.map((form, n) => [body.heightCm, form, (i + n) % 2 > 0, body] as const),
  );
  it.each(bodies)(
    "has the hand on the ball where it leaves it: %s cm, %s, winding up: %s",
    (_, form, winds, body) => {
      const script = planned(nameOf(form, winds), "fastball", body);
      const pitcher = pitcherIn(script);
      const release = pitcher.forced!.t;
      const hand = `hand_${pitcher.throws === "L" ? "l" : "r"}` as const;
      for (const off of [-0.03, -0.01, 0]) {
        const { root, scale, pose } = sampleActor(pitcher, release + off);
        const wrist = toWorld(root, scale, jointsOf(pose)[hand]);
        // A hand is about 20 cm long, and at the end the ball rolls off the fingertips.
        const reach = apart(sampleBall(script, release + off)!, wrist) / scale;
        expect(reach, `${off} s from letting go`).toBeGreaterThan(0.1);
        expect(reach, `${off} s from letting go`).toBeLessThan(0.25);
      }
    },
  );

  // Two deliveries were recorded, and a player's style picks one.
  const feet = forms.flatMap((form) =>
    [true, false].flatMap((winds) => [
      [form, winds, "first"] as const,
      [form, winds, "second"] as const,
    ]),
  );
  it.each(feet)(
    "leaves the front foot planted: %s, winding up: %s, %s delivery",
    (form, winds, which) => {
      const id = nameOf(form, winds, (style) => style < 0.45 === (which === "first"));
      const pitcher = shownBy(id, "fastball");
      const front = pitcher.throws === "L" ? "foot_r" : "foot_l";
      const footAt = (actor: typeof pitcher, t: number): Vec3 => {
        const { root, scale, pose } = sampleActor(actor, t);
        return toWorld(root, scale, jointsOf(pose)[front]);
      };
      const alone = { ...pitcher, forced: undefined };
      const release = pitcher.forced!.t;
      for (let off = -0.25; off < 0.15; off += 0.01)
        expect(
          apart(footAt(pitcher, release + off), footAt(alone, release + off)),
          `${off.toFixed(2)} s from letting go`,
        ).toBeLessThan(0.05);
    },
  );
});
