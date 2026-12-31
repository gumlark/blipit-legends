import { describe, expect, it } from "vitest";

import type { Ballpark, GroundSpot } from "../contract";
import { environmentImpact } from "./environment";
import {
  boundaryAt,
  fenceDistance,
  insidePark,
  intoWall,
  isAtFence,
  roomAt,
  validPark,
  wallHeight,
} from "./field";
import { lungeReach, REACH } from "./move";
import { wallForContact } from "./park";

const park: Ballpark = {
  fence: [
    [-45, 94, 4],
    [0, 90, 3],
    [45, 120, 1],
  ],
  warningTrackWidth: 4,
};
const pole = (hand: number, up: number, out = 0): GroundSpot => [
  hand * (up + out) * Math.SQRT1_2,
  (out - up) * Math.SQRT1_2,
];
describe("a fair wall supplied by the host", () => {
  it("gives a collision the local limit for a player's centre only near the wall", () => {
    expect(wallForContact([0, -60])).toBeUndefined();
    expect(wallForContact([0, -60], park)).toBeUndefined();
    const wall = wallForContact([0, -121])!;
    expect(wall.at[0]).toBeCloseTo(0, 6);
    expect(wall.at[1]).toBeCloseTo(-121.52, 6);
    expect(wall.normal[1]).toBeCloseTo(-1, 6);
    const corner = wallForContact([0, -89.6], park)!;
    expect(corner.at[1]).toBeCloseTo(-89.6, 6);
    expect(corner.normal[0]).toBeGreaterThan(0);
  });

  it("rejects the whole profile even if only a later section is malformed", () => {
    const broken: unknown[] = [
      [],
      [[-45, 91, 2]],
      [
        [-44, 91, 2],
        [45, 95, 3],
      ],
      [
        [-45, 91, 2],
        [44, 95, 3],
      ],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [1, 91, 3],
        [45, 95, 3],
      ],
      [
        [-45, 91, 2],
        [8, 90, 3],
        [7, 91, 3],
        [45, 95, 3],
      ],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [45, Infinity, 3],
      ],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [45, 95, NaN],
      ],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [45, 95, 0],
      ],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [45, 37, 2],
      ],
      [[-45, 91, 2], [1, 90, 3], null, [45, 95, 2]],
      [
        [-45, 91, 2],
        [1, 90, 3],
        [45, "95", 2],
      ],
    ];
    for (const fence of broken) {
      const bad = { fence } as Ballpark;
      expect(validPark(bad)).toBe(false);
      expect(boundaryAt([0, -90], bad)).toEqual(boundaryAt([0, -90]));
    }
    for (const bad of [
      { ...park, warningTrackWidth: -1 },
      { ...park, ground: { restitution: 0.4, friction: NaN } },
      { ...park, dirt: { restitution: 1.1, friction: 0.4 } },
    ]) {
      expect(validPark(bad)).toBe(false);
      expect(boundaryAt([0, -90], bad)).toEqual(boundaryAt([0, -90]));
    }
  });
  it("interpolates radius and height and gives the local wall normal", () => {
    const theta = Math.PI / 8;
    const spot: GroundSpot = [105 * Math.sin(theta), -105 * Math.cos(theta)];
    expect(fenceDistance(22.5, park)).toBe(105);
    const { room, height, normal } = boundaryAt(spot, park);
    expect(room).toBeCloseTo(0, 4);
    expect(height).toBeCloseTo(2, 4);
    const slope = 30 / (Math.PI / 4);
    const dx = slope * Math.sin(theta) + 105 * Math.cos(theta);
    const dz = -slope * Math.cos(theta) + 105 * Math.sin(theta);
    expect(dx * normal[0] + dz * normal[1]).toBeCloseTo(0, 4);
    expect(Math.hypot(...normal)).toBeCloseTo(1, 6);
    expect(normal).toEqual(intoWall(spot, park));
    expect(roomAt(insidePark([0, -96], park), park)).toBeGreaterThanOrEqual(0.39999);
    expect(isAtFence([0, -89], park)).toBe(true);
    expect(isAtFence([0, -121], park)).toBe(false);
    expect(lungeReach("leap", [0, -89], park)).toBe(REACH.fence);
    expect(lungeReach("leap", [0, -89])).toBe(REACH.leap);
  });
  // Last step of LF 3003 (pitch 62, tick 291) and RF 3005 (pitch 148, tick 289)
  // before the park moves them back. Each just crossed the join beside a foul pole.
  it.each([
    [-73.473129236, -66.917851123],
    [73.496816846, -66.882336839],
  ])("stays clear of both panels without a jump near the pole at x = %f", (x, z) => {
    const to: GroundSpot = [x, z];
    const inside = insidePark(to);
    const blocked = 0.4 - roomAt(to);
    expect(blocked).toBeGreaterThan(0);
    expect(roomAt(inside)).toBeGreaterThanOrEqual(0.39999);
    expect(Math.hypot(x - inside[0], z - inside[1])).toBeLessThan(blocked + 0.003);
    expect(insidePark(inside)).toEqual(inside);
    expect(insidePark([-x, z])).toEqual([-inside[0], inside[1]]);
  });

  it("joins each foul rail to its own pole without moving the backstop", () => {
    for (const [hand, depth, height] of [
      [-1, 94, 4],
      [1, 120, 1],
    ] as const) {
      expect(roomAt(pole(hand, depth), park)).toBeCloseTo(0, 6);
      expect(wallHeight(pole(hand, depth), park)).toBeCloseTo(height, 6);
      expect(roomAt(pole(hand, depth, 0.001), park)).toBeCloseTo(0, 3);
      expect(roomAt(pole(hand, depth - 1, 0.2), park)).toBeGreaterThan(0);
      expect(roomAt(pole(hand, depth + 1, 0.2), park)).toBeLessThan(0);
      // As drawn: the fence goes on at its height to the first corner, and the low rail begins.
      expect(wallHeight(pole(hand, depth, 0.001), park)).toBeCloseTo(height, 6);
      expect(wallHeight(pole(hand, depth - 3, 5), park)).toBe(1.1);
      expect(roomAt(pole(hand, 15, 3), park)).toBe(roomAt(pole(hand, 15, 3)));
    }
    expect(boundaryAt([0, 18], park)).toEqual(boundaryAt([0, 18]));
  });
  it("uses the same wall to place warning track material and judge a fly", () => {
    const landing = (depth: number) =>
      environmentImpact({
        from: { x: 0, y: 0.02, z: -depth },
        to: { x: 0, y: -0.02, z: -depth },
        velocity: { x: 0, y: -4, z: 0 },
        spin: { x: 0, y: 0, z: 0 },
        landed: false,
        park,
      });
    expect(landing(85)?.velocity.y).toBeCloseTo(1.6, 6);
    expect(landing(87)?.velocity.y).toBeCloseTo(2.2, 6);
    const fly = (y: number) =>
      environmentImpact({
        from: { x: 0, y, z: -89.9 },
        to: { x: 0, y, z: -90.1 },
        velocity: { x: 0, y: 0, z: -20 },
        spin: { x: 0, y: 0, z: 0 },
        landed: false,
        park,
      });
    expect(fly(2.99)?.how).toBe("rebound");
    expect(fly(3.01)?.how).toBe("fence");
  });
});
