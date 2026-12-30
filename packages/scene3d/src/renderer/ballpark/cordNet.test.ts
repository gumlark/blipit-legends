import R from "@dimforge/rapier3d-compat";
import { Mesh } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { BALL_RADIUS, type Vec3 } from "../../field/geometry";
import type { Rapier } from "../../physics/rapier";
import type { BigNetTouch } from "../../timeline/types";
import { bigNetBetween, NET_STILL } from "./bigNet";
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
  it("is pushed out by a ball, swings back and hangs still again", () => {
    const net = createCordNet();
    const still = deepest(net);
    expect(still).toBeLessThan(0.1);
    net.push(touch, 0.08);
    expect(deepest(net)).toBeGreaterThan(0.9);
    // The rest of the net, the piece around the ball and the threads in the middle of that.
    expect(net.group.children).toHaveLength(3);
    net.push(touch, NET_STILL + 0.1);
    expect(net.group.children).toHaveLength(1);
    expect(deepest(net)).toBe(still);
    net.dispose();
  });

  it("looks the same at a moment however the picture got there", () => {
    const [played, sought] = [createCordNet(), createCordNet()];
    for (let since = 0.01; since < 0.3; since += 0.01) played.push(touch, since);
    played.push(touch, 0.3);
    sought.push(touch, 0.3);
    const places = ({ group }: typeof played) =>
      (group.children[1] as Mesh).geometry.attributes["position"]!.array;
    expect(places(played)).toEqual(places(sought));
  });
});

describe("the same net with physics", () => {
  beforeAll(() => R.init());
  const hung = () => {
    const net = createCordNet();
    net.usePhysics(R as unknown as Rapier);
    return net;
  };
  const thrown = (up = at[1]): BigNetTouch & { velocity: Vec3 } => ({
    ...touch,
    at: [at[0], up, at[2]],
    velocity: [way[0] * 35, 4, way[2] * 35],
  });

  it.each([2.31, 4.07, 6.86])("holds the ball that it says falls out of it, %f m up", (up) => {
    const net = hung();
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
