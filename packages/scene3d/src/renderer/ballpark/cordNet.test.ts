import { Mesh } from "three";
import { describe, expect, it } from "vitest";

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
