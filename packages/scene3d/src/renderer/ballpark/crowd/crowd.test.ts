import { type InstancedBufferGeometry, type Mesh, PerspectiveCamera } from "three";
import { describe, expect, it, vi } from "vitest";

import type { QualityLevel, TeamLook } from "../../types";
import { handsNear } from "../stands";
import { createCrowd } from ".";
import { FLOATS } from "./batches";
import { madeUp } from "./madeUp.testHelper";

vi.mock("./letters", async () => {
  const three = await import("three");
  return { createLetters: () => new three.Texture() };
});
/** Twenty seats, round where the foul ball of these checks comes down. */
vi.mock("../stands", async (original) => {
  const stands = await original<typeof import("../stands")>();
  const [x, , z] = stands.handsNear(44, -14)!;
  const near = stands
    .buildSeats()
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
    .slice(0, 20);
  return { ...stands, buildSeats: () => near } satisfies typeof stands;
});

const teams: readonly [TeamLook, TeamLook] = [
  { primary: "#1f4e8c", secondary: "#f2b632", home: false, abbreviation: "HAR" },
  { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" },
];
const library = madeUp();
const open = (quality: QualityLevel) => createCrowd({ library, quality, teams, identity: "x" });

const cameraAt = (from: [number, number, number], to: [number, number, number], fov: number) => {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.1, 3000);
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
};
const nearStands = cameraAt([0, 6, 0], [...handsNear(44, -14)!], 12);

/** Everybody the viewer sees, or with 1 the lighter crowd of a second camera. */
const batchesOf = (crowd: ReturnType<typeof open>, set: 0 | 1 = 0) =>
  crowd.group.children[set]?.children ?? [];

/** Everything sent to the GPU this frame. */
const snapshot = (crowd: ReturnType<typeof open>): number[] =>
  batchesOf(crowd).flatMap((child) => {
    const g = (child as Mesh).geometry as InstancedBufferGeometry;
    const pose = g.getAttribute("pose") as unknown as { data: { array: Float32Array; stride: number } }; // prettier-ignore
    return Array.from(pose.data.array.slice(0, g.instanceCount * pose.data.stride));
  });
const triangles = (crowd: ReturnType<typeof open>, set: 0 | 1 = 0): number =>
  batchesOf(crowd, set).reduce((sum, child) => {
    const g = (child as Mesh).geometry as InstancedBufferGeometry;
    return sum + (g.index!.count / 3) * g.instanceCount;
  }, 0);

it("feeds the same sections, pose pairs, props and walking paths to both TV materials", async () => {
  const { spectatorNodes } = await import("./spectatorNodes");
  const gl = open("medium");
  const gpu = createCrowd({
    library,
    quality: "medium",
    teams,
    identity: "x",
    material: spectatorNodes,
  });
  try {
    for (const [n, camera] of [
      nearStands,
      cameraAt([10, 4, 0], [...handsNear(44, -14)!], 24),
      nearStands,
    ].entries()) {
      gl.update(n, camera);
      gpu.update(n, camera);
      expect(snapshot(gpu).length).toBeGreaterThan(0);
      expect(snapshot(gpu)).toEqual(snapshot(gl));
      expect(triangles(gpu)).toBe(triangles(gl));
    }
    for (const mesh of batchesOf(gpu))
      expect((mesh as Mesh).material).toMatchObject({ isNodeMaterial: true });
  } finally {
    gl.dispose();
    gpu.dispose();
  }
});

const POSES = ["clap_high_open", "stoop_left", "stoop_right", "ball_up"].map(library.pose);
/** How many are going for a ball: hands up, down on the floor or holding it. */
const chasing = (crowd: ReturnType<typeof open>): number => {
  const all = snapshot(crowd);
  let count = 0;
  for (let i = 0; i < all.length; i += FLOATS)
    if (POSES.includes(all[i + (all[i + 3]! > 0.5 ? 2 : 1)]!)) count++;
  return count;
};

describe("the crowd over time", () => {
  it("freezes when the clock is paused and matches again after seeking back", () => {
    const crowd = open("low");
    crowd.update(20, nearStands);
    const first = snapshot(crowd);
    crowd.update(20, nearStands);
    expect(snapshot(crowd)).toEqual(first);
    crowd.react("roar", 1, 1);
    crowd.update(23, nearStands);
    expect(snapshot(crowd)).not.toEqual(first);
    // The roar lies ahead of this moment, so nobody has heard it yet.
    crowd.update(19, nearStands);
    crowd.update(20, nearStands);
    expect(snapshot(crowd)).toEqual(first);
    crowd.dispose();
  });

  it("holds still between reactions when motion is reduced", () => {
    const crowd = open("low");
    crowd.setReducedMotion(true);
    crowd.update(20, nearStands);
    const first = snapshot(crowd);
    crowd.update(31, nearStands);
    expect(snapshot(crowd)).toEqual(first);
    crowd.dispose();
  });

  it("gets up once for a ball at any speed, and sits down if it never comes", () => {
    const from: [number, number, number] = [0, 6, 0];
    const at = handsNear(44, -14)!;
    const watching = cameraAt(from, [...at], 12);
    /** Shares of people on their feet, frame by frame, with `rate` seconds of play in each. */
    const film = (rate: number, skipped = Infinity): number[] => {
      const crowd = open("medium");
      const up: number[] = [];
      const last = Math.min(26, 20.1 + 3.2 / rate);
      for (let time = 20, play = 0; time < last; time += 1 / 30, play += rate / 30) {
        const left = 3.2 - play;
        const coming = left > 0 && play < skipped;
        crowd.expect(coming ? { at: [...at], seconds: left / rate } : null);
        crowd.update(time, watching);
        up.push(chasing(crowd));
      }
      crowd.dispose();
      return up;
    };
    for (const rate of [0.5, 1, 1.1, 1.9]) {
      const up = film(rate).slice(0, Math.floor((3.2 / rate) * 30));
      // In slow motion this film ends before the ball lands.
      if (rate !== 0.5) expect(up.at(-1), `rate ${rate}`).toBeGreaterThan(5);
      up.forEach((count, i) => expect(count).toBeGreaterThanOrEqual(up[i - 1] ?? 0));
    }
    const skipped = film(1, 2.2);
    expect(skipped[Math.floor(3.2 * 30)]).toBe(0);
  });

  it("reacts once to a just-landed foul on Low and stays still with reduced motion", () => {
    const at = handsNear(44, -14)!;
    const watching = cameraAt([0, 6, 0], [...at], 12);
    const film = (repeat: boolean, reduced: boolean) => {
      const crowd = open("low");
      crowd.setReducedMotion(reduced);
      crowd.update(20, watching);
      const before = snapshot(crowd);
      for (let frame = 0; frame < 8; frame++) {
        crowd.expect(repeat || !frame ? { at, seconds: 0 } : null);
        crowd.update(20 + (frame + 1) / 10, watching);
      }
      const after = snapshot(crowd);
      const attempts = chasing(crowd);
      crowd.dispose();
      return { before, after, attempts };
    };
    const normal = film(false, false);
    expect(normal.attempts).toBeGreaterThan(0);
    expect(film(true, false).after).toEqual(normal.after);
    const quiet = film(true, true);
    expect(quiet.after).toEqual(quiet.before);
  });

  it("looks where it is told to", () => {
    const crowd = open("low");
    crowd.update(20, nearStands);
    const first = snapshot(crowd);
    crowd.setFocus([40, 20, -60]);
    crowd.update(21, nearStands);
    crowd.update(20, nearStands);
    expect(snapshot(crowd)).not.toEqual(first);
    crowd.setFocus(null);
    crowd.update(21, nearStands);
    crowd.update(20, nearStands);
    expect(snapshot(crowd)).toEqual(first);
    crowd.dispose();
  });

  it("claps along with a tune until it is stopped, and saves the song for the first note", () => {
    const claps = Array.from({ length: 20 }, (_, i) => i * 0.5);
    const rally = { startsIn: 0.5, seconds: 10, claps, sung: false };
    const at = (time: number, act: (crowd: ReturnType<typeof open>) => void): number[] => {
      const crowd = open("low");
      crowd.update(20, nearStands);
      act(crowd);
      crowd.update(time, nearStands);
      const seen = snapshot(crowd);
      crowd.dispose();
      return seen;
    };
    const idle = at(26, () => {});
    expect(at(26, (c) => c.keepTime(rally))).not.toEqual(idle);
    expect(
      at(26, (c) => {
        c.keepTime(rally);
        c.keepTime(null);
      }),
    ).toEqual(idle);
    const song = { startsIn: 8, seconds: 37, claps: [0.4, 0.8], sung: true };
    const announced = at(26, (c) => {
      c.keepTime(song);
      c.react("stretch", 1, null);
    });
    expect(announced).not.toEqual(at(26, (c) => c.react("stretch", 1, null)));
  });

  it("sings straight away when the sound is off and no music is ever announced", () => {
    const sing = (hush: boolean): number[] => {
      const crowd = open("low");
      crowd.update(20, nearStands);
      if (hush) crowd.keepTime(null);
      crowd.react("stretch", 1, null);
      crowd.update(26, nearStands);
      const seen = snapshot(crowd);
      crowd.update(20 + 26, nearStands);
      expect(snapshot(crowd)).not.toEqual(seen);
      crowd.dispose();
      return seen;
    };
    const quiet = open("low");
    quiet.update(26, nearStands);
    expect(sing(false)).not.toEqual(snapshot(quiet));
    expect(sing(true)).toEqual(sing(false));
    quiet.dispose();
  });
});
