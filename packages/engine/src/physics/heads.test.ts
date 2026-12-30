import { describe, expect, it } from "vitest";

import type { Vector } from "./batPhysics";
import { facing, headAtPitch, type HeadPose } from "./heads";
import { cross, dot } from "./impact";

const turned = (v: Vector, q: HeadPose["turn"]): Vector => {
  const t = cross(q, v);
  const u = cross(q, t);
  return {
    x: v.x + 2 * (q.w * t.x + u.x),
    y: v.y + 2 * (q.w * t.y + u.y),
    z: v.z + 2 * (q.w * t.z + u.z),
  };
};
const FACE = { x: 0, y: 0, z: 1 };
const TOP = { x: 0, y: 1, z: 0 };

describe("which way a head is turned", () => {
  it("is right whichever way somebody looks", () => {
    for (const face of [
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
      { x: 1, y: 0, z: 0 },
      { x: -0.6, y: 0, z: -0.8 },
      { x: 0.48, y: -0.6, z: -0.64 },
    ])
      for (const top of [TOP, { x: 0, y: -1, z: 0 }]) {
        const turn = facing(face, top);
        expect(dot(turn, turn) + turn.w * turn.w).toBeCloseTo(1, 9);
        expect(dot(turned(FACE, turn), face)).toBeCloseTo(1, 9);
        expect(dot(turned(TOP, turn), top)).toBeGreaterThan(0);
      }
  });

  it("has the batter look out at the pitcher, and those behind the plate as well", () => {
    for (const standing of [
      { who: "batter", bats: "R" },
      { who: "batter", bats: "L" },
      { who: "catcher" },
      { who: "umpire" },
    ] as const)
      expect(turned(FACE, headAtPitch(standing).turn).z).toBeLessThan(-0.6);
    expect(turned(FACE, headAtPitch({ who: "pitcher", throws: "R" }).turn).z).toBeCloseTo(1, 9);
  });
});

describe("where a head is", () => {
  it("is the mirror image from the other side of the plate", () => {
    const [right, left] = (["R", "L"] as const).map((bats) => headAtPitch({ who: "batter", bats }));
    expect(right!.position.x).toBeLessThan(0);
    expect(left!.position).toEqual({ ...right!.position, x: -right!.position.x });
    const [a, b] = [turned(FACE, right!.turn), turned(FACE, left!.turn)];
    expect(b.x).toBeCloseTo(-a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
  });

  it("is higher up for somebody taller", () => {
    const tall = headAtPitch({ who: "batter", bats: "R", heightCm: 201 }).position.y;
    expect(tall).toBeCloseTo((headAtPitch({ who: "batter", bats: "R" }).position.y * 201) / 183, 9);
  });

  it("goes down with a catcher who reaches for a low pitch", () => {
    const reach = (pitch: number) => headAtPitch({ who: "catcher", pitch }).position;
    expect(reach(0.1)).toEqual(reach(0.3));
    expect(reach(0.45).y).toBeGreaterThan(reach(0.3).y);
    expect(reach(0.65).y).toBeGreaterThan(reach(0.45).y);
    expect(reach(1.2)).toEqual(reach(0.65));
    // Still in his crouch when the bat got a piece of it.
    expect(headAtPitch({ who: "catcher" }).position.y).toBeGreaterThan(reach(1.2).y);
  });
});
