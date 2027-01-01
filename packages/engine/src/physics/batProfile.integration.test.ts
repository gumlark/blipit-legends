import { strike } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, expect, it } from "vitest";

import type { BatPhysics, BatTouch, Vector } from "./batPhysics";
import { struckWood, sweepWood } from "./batProfile";
import { add, BAT, dot, freeBat, RADIUS, STRUCK_BALL, WOOD } from "./impact";

let original: BatPhysics;
beforeAll(async () => {
  [original] = await Promise.all([loadPhysics(), R.init()]);
});

const zero = { x: 0, y: 0, z: 0 };
const axis = { ...zero, x: 1 };
const pivot = { ...zero, x: BAT.pivot };

// Compare exactly the same motion and cut-off with the three live capsules.
function compare(position: Vector, velocity: Vector, duration: number) {
  let old: BatTouch | undefined;
  for (const [lo, hi, radius] of WOOD) {
    const contact = original.sweepSphereCapsule({
      duration,
      sphere: { position, velocity, radius: RADIUS },
      capsule: {
        start: { ...zero, x: lo },
        end: { ...zero, x: hi },
        radius,
        pivot,
        angularVelocity: zero,
      },
    });
    if (contact.status === "hit" && (!old || contact.time < old.time)) old = contact;
  }
  const hit = sweepWood(position, velocity, pivot, zero, () => axis, duration);
  const at = (time: number) => ({ position: add(position, velocity, time), velocity, spin: zero });
  const before =
    old && strike(R, STRUCK_BALL, at(old.time), freeBat(pivot, axis, zero, old.point.x));
  const after = hit && strike(R, STRUCK_BALL, at(hit.time), struckWood(pivot, axis, zero, hit));
  if (hit) {
    const separation = add(at(hit.time).position, hit.point, -1);
    expect(dot(separation, hit.normal)).toBeCloseTo(RADIUS, 6);
    expect(after).toBeTruthy();
    expect(dot(after!.velocity, hit.normal)).toBeGreaterThan(dot(velocity, hit.normal));
  }
  return { old, hit, before, after };
}

const across = (x: number, distance: number) =>
  compare({ ...zero, x, z: -0.2 }, { ...zero, z: 40 }, (0.2 - distance) / 40);

it("loses the old shoulder hit, gains a rim hit and preserves clear misses", () => {
  const shoulder = across(0.56, RADIUS + 0.03);
  expect(shoulder.before).toBeTruthy();
  expect(shoulder.hit).toBeUndefined();
  const rim = across(0.85, RADIUS + 0.03);
  expect(rim.old).toBeUndefined();
  expect(rim.after).toBeTruthy();
  const miss = across(0.72, RADIUS + 0.034);
  expect(miss.old).toBeUndefined();
  expect(miss.hit).toBeUndefined();
});

it("changes the normal and exit on the taper and resolves the end lip", () => {
  const taper = across(0.56, 0);
  expect(taper.old!.normal.x).toBeCloseTo(0, 3);
  expect(taper.hit!.normal.x).toBeLessThan(-0.04);
  expect(taper.after!.velocity.x).toBeLessThan(taper.before!.velocity.x);
  const end = compare({ ...zero, x: 1, z: 0.012 }, { ...zero, x: -40 }, 0.005);
  // At this offset the very end of the rim is closer than the inward slope.
  const radial = 0.0205 - 0.012;
  const expected = (1 - BAT.length - Math.sqrt(RADIUS * RADIUS - radial * radial)) / 40;
  expect(end.hit!.time).toBeCloseTo(expected, 7);
  expect(end.hit!.time).toBeLessThan(end.old!.time);
  const centre = compare({ ...zero, x: 1 }, { ...zero, x: -40 }, 0.005);
  expect(centre.hit!.time).toBeGreaterThan(centre.old!.time);
  expect(end.after!.velocity.x).toBeGreaterThan(-40);
});

it("does not manufacture a strike on a tangent travelling away", () => {
  const tangent = { x: 0.72, y: 0.0329 + RADIUS, z: 0 };
  expect(compare(tangent, { ...zero, z: 40 }, 0.003).hit).toBeUndefined();
});

it("resolves a shallow blow on the spinning cup lip but misses 10 micrometres farther out", () => {
  // Independently construct contact halfway down the first inward slope.
  // The ball is off axis, so the near side of the cup has a unique normal.
  const k = BAT.length / 0.8505;
  const point = { x: 0.85 * k, y: 0, z: 0.0185 };
  const dx = 0.001 * k;
  const dr = 0.004;
  const length = Math.hypot(dx, dr);
  const normal = { x: dr / length, y: 0, z: -dx / length };
  const tangent = { x: dx / length, y: 0, z: dr / length };
  const spin = { ...zero, y: 40 };
  const surface = { x: spin.y * point.z, y: 0, z: -spin.y * (point.x - BAT.pivot) };
  const velocity = add(add(surface, tangent, 40), normal, -0.2);
  const at = 0.00001;
  const direction = (t: number) => {
    const angle = spin.y * (t - at);
    return { x: Math.cos(angle), y: 0, z: -Math.sin(angle) };
  };
  const start = add(add(point, normal, RADIUS), velocity, -at);
  const sweep = (position: Vector) => sweepWood(position, velocity, pivot, spin, direction, 2 * at);
  expect(sweep(add(start, normal, 0.00001))).toBeUndefined();
  const touch = sweep(start)!;
  expect(touch).toBeDefined();
  expect(Math.abs(touch.time - at)).toBeLessThan(0.0000005);
  expect(touch.station).toBeCloseTo(point.x, 5);
  expect(dot(touch.normal, normal)).toBeGreaterThan(0.99999);
  expect(dot(add(touch.surfaceVelocity, velocity, -1), touch.normal)).toBeCloseTo(0.2, 2);
  const ball = { position: add(start, velocity, touch.time), velocity, spin: zero };
  const bat = struckWood(pivot, direction(touch.time), spin, touch);
  const exit = strike(R, STRUCK_BALL, ball, bat);
  expect(exit).toBeTruthy();
  expect(STRUCK_BALL.mass * dot(add(exit!.velocity, velocity, -1), normal)).toBeGreaterThan(0);
});
