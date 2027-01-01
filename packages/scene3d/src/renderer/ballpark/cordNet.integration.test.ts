import R from "@dimforge/rapier3d-compat";
import { Mesh } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { BALL_RADIUS, type Vec3 } from "../../field/geometry";
import type { Rapier } from "../../physics/rapier";
import type { BigNetTouch } from "../../timeline/types";
import { bigNetBetween, NET_HEIGHT, NET_STILL } from "./bigNet";
import { createCordNet } from "./cordNet";

const { at, way } = bigNetBetween([0, 1, 0], [3, 6, 30])!;
const touch: BigNetTouch = { t: 4, at, way, speed: 35 };

/** Metres that the farthest corner of the net is out of its still sheet. */
const deepest = ({ group }: ReturnType<typeof createCordNet>): number => {
  let most = 0;
  group.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [x, z] = [position!.getX(i) - at[0], position!.getZ(i) - at[2]];
      if (Math.hypot(x, z) < 1) most = Math.max(most, x * way[0] + z * way[2]);
    }
  });
  return most;
};

describe("the net behind the plate", () => {
  it("offers the two-sided cord material to shader compilation before the first hit", () => {
    const net = createCordNet();
    try {
      const sheet = net.group.children[0]!;
      const sample = sheet.children[0] as Mesh;
      expect(sample).toBeInstanceOf(Mesh);
      expect(sample.visible).toBe(false);
      expect(sample.geometry.getAttribute("color").itemSize).toBe(4);
      net.push(touch, 0.08);
      const threads = net.group.children[2] as Mesh;
      expect(threads.material).toBe(sample.material);
      expect(threads.visible).toBe(true);
    } finally {
      net.dispose();
    }
  });

  it("keeps the moving net visible at impact without the WebGL cord shader", () => {
    const full = createCordNet();
    const sheet = createCordNet("sheet");
    try {
      full.push(touch, 0.08);
      sheet.push(touch, 0.08);
      expect(sheet.group.children).toHaveLength(2);
      const patch = (net: typeof full) => (net.group.children[1] as Mesh).geometry;
      const here = patch(sheet);
      const there = patch(full);
      expect(here.getAttribute("position").array).toEqual(there.getAttribute("position").array);
      const color = here.getAttribute("color");
      const faded = there.getAttribute("color");
      // The grid can be clipped by the ground. Find the pocket by its distance out.
      const points = here.getAttribute("position");
      const out = (i: number) =>
        (points.getX(i) - at[0]) * way[0] + (points.getZ(i) - at[2]) * way[2];
      let middle = 0;
      for (let i = 1; i < points.count; i++) if (out(i) > out(middle)) middle = i;
      expect(faded.getW(middle)).toBe(0);
      expect(color.getW(middle)).toBeGreaterThan(0);
      expect(out(middle)).toBeGreaterThan(0.9);
      sheet.push(touch, NET_STILL + 0.1);
      expect(sheet.group.children).toHaveLength(1);
      expect(deepest(sheet)).toBeLessThan(0.1);
    } finally {
      full.dispose();
      sheet.dispose();
    }
  });
});

describe("the same net with physics", () => {
  beforeAll(() => R.init());
  const hung = (detail?: Parameters<typeof createCordNet>[0]) => {
    const net = createCordNet(detail);
    net.usePhysics(R as unknown as Rapier);
    return net;
  };
  const thrown = (up = at[1]): BigNetTouch & { velocity: Vec3 } => ({
    ...touch,
    at: [at[0], up, at[2]],
    velocity: [way[0] * 35, 4, way[2] * 35],
  });

  it("keeps the fine sheet on the cable even when the pocket reaches the top", () => {
    const net = hung();
    const ball = thrown(NET_HEIGHT);
    try {
      for (let picture = 0; picture < 1000; picture++) net.push(ball, -1);
      const cable = (since: number) => {
        net.push(ball, since);
        const position = (net.group.children[1] as Mesh).geometry.getAttribute("position");
        const points: number[] = [];
        for (let i = 0; i < position.count; i++) {
          const y = position.getY(i);
          if (y > NET_HEIGHT) throw new Error(`Sheet reaches ${y} m`);
          if (y === NET_HEIGHT) points.push(position.getX(i), position.getZ(i));
        }
        expect(points.length).toBeGreaterThan(0);
        return points;
      };
      expect(cable(0.01)).toEqual(cable(0.5));
    } finally {
      net.dispose();
    }
  });
  it.each([
    [2.31, "threads"],
    [4.07, "threads"],
    [6.86, "threads"],
    [4.07, "sheet"],
  ] as const)("holds the ball that it says falls out of it, %f m up (%s)", (up, detail) => {
    const net = hung(detail);
    const ball = thrown(up);
    // Pictures before the pitch, in which it is worked out.
    for (let picture = 0; picture < 1000; picture++) net.push(ball, -1);
    for (let since = 0.01; since < 0.6; since += 0.01) {
      net.push(ball, since);
      const is = ball.falls!(since);
      const { position } = (net.group.children[1] as Mesh).geometry.attributes;
      const out = (x: number, z: number) => (x - at[0]) * way[0] + (z - at[2]) * way[2];
      // The deepest cord around it, seen straight at the net, which may lie in folds. It can swing past by
      // a ball for a moment after it let go.
      let [cord, touches] = [-Infinity, Infinity];
      for (let i = 0; i < position!.count; i++) {
        const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
        const beside = Math.hypot((x - is[0]) * way[2] - (z - is[2]) * way[0], y - is[1]);
        if (beside < 0.1) cord = Math.max(cord, out(x, z));
        touches = Math.min(touches, Math.hypot(x - is[0], y - is[1], z - is[2]));
      }
      expect(out(is[0], is[2]) - cord, `${since} s`).toBeLessThan(0.1);
      if (since < 0.25) expect(touches).toBeLessThan(0.06);
    }
    net.dispose();
  });

  it("lays its cords around the back of the ball, and none through it", () => {
    const net = hung();
    const ball = thrown();
    for (let picture = 0; picture < 1000; picture++) net.push(ball, -1);
    for (let since = 0.02; since < 0.5; since += 0.02) {
      net.push(ball, since);
      const is = ball.falls!(since);
      const { position } = (net.group.children[2] as Mesh).geometry.attributes;
      let [closest, behind] = [Infinity, 0];
      for (let i = 0; i < position!.count; i++) {
        const [x, y, z] = [position!.getX(i) - is[0], position!.getY(i) - is[1], position!.getZ(i) - is[2]]; // prettier-ignore
        const away = Math.hypot(x, y, z);
        closest = Math.min(closest, away);
        if (away < BALL_RADIUS + 0.003 && x * way[0] + z * way[2] > 0) behind++;
      }
      expect(closest, `${since} s`).toBeGreaterThan(BALL_RADIUS);
      if (since < 0.25) expect(behind, `${since} s`).toBeGreaterThan(10);
    }
    net.dispose();
  });

  it("goes by the formula, ball and all, when it is asked for at once", () => {
    const [net, plain] = [hung(), createCordNet()];
    const ball = { ...thrown(), falls: () => at };
    net.push(ball, 0.1);
    plain.push(touch, 0.1);
    expect(ball.falls).toBeUndefined();
    expect(deepest(net)).toBe(deepest(plain));
    net.dispose();
    plain.dispose();
  });
});
