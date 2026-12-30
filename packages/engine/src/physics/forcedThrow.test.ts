import { describe, expect, it } from "vitest";

import type { ForcedThrowName } from "../contract";
import { FORCED_THROWS, leavesHand } from "./forcedThrow";
import { forcedDelivery, pitchAtPlate, type Pitcher3D } from "./pitchFlight3d";

const names = ["forces-fastball", "forces-curveball"] as const;
const [name] = names;
const by: Pitcher3D = { throws: "R", movement: 0, heightCm: 187 };
const speedOf = ({ x, y, z }: { x: number; y: number; z: number }) => Math.hypot(x, y, z);

const flown = (x: number, name: ForcedThrowName) => {
  const pitcher = by;
  const thrown = forcedDelivery(name, x, pitcher);
  const { release, spin, speed, spot } = thrown;
  const flight = {
    kind: FORCED_THROWS[name].kind,
    speed,
    spot,
    release,
    spin,
    arrives: 0,
    seen: spot,
  } as const;
  return { thrown, plate: pitchAtPlate(flight, pitcher) };
};

describe("a pitch that muscles and fingers threw", () => {
  const aims = names.flatMap((thrown) => [-1.7, 0, 0.6].map((x) => [thrown, x] as const));
  it.each(aims)("%s comes to %d at the plate because he faces that way", (name, x) => {
    const { thrown, plate } = flown(x, name);
    const { velocity } = FORCED_THROWS[name];
    // The way it leaves the hand is the throw's own, up and down too, and nothing bent it on the way.
    const { releaseVelocity } = plate;
    expect(speedOf(releaseVelocity)).toBeCloseTo(Math.hypot(...velocity), 3);
    expect(releaseVelocity.y).toBeCloseTo(velocity[1], 1);
    expect(plate.position.x).toBeCloseTo(x * 0.2525, 2);
    expect(Math.abs(thrown.spot.y)).toBeLessThan(1);
    expect(Math.hypot(...thrown.spin)).toBeCloseTo(Math.hypot(...FORCED_THROWS[name].spin), 1);
  });

  it("is a mirror image from the left, and higher from somebody taller", () => {
    const right = leavesHand(name, { throws: "R", facing: 0.1 });
    const left = leavesHand(name, { throws: "L", facing: -0.1 });
    expect(left.at.x).toBeCloseTo(-right.at.x);
    expect(left.velocity.x).toBeCloseTo(-right.velocity.x);
    expect(left.spin.x).toBeCloseTo(right.spin.x);
    expect(left.spin.y).toBeCloseTo(-right.spin.y);
    const tall = leavesHand(name, { throws: "R", heightCm: 200, facing: 0.1 });
    expect(tall.at.y).toBeGreaterThan(right.at.y);
    expect(speedOf(tall.velocity)).toBeCloseTo(speedOf(right.velocity));
  });
});
