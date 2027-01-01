import { describe, expect, it } from "vitest";

import type { ForcedThrowName } from "../contract";
import { PITCH_KINDS } from "../people";
import { armFormOf, FORCED_THROWS, forcedThrowOf, leavesHand } from "./forcedThrow";
import { forcedDelivery, pitchAtPlate, type Pitcher3D } from "./pitchFlight3d";

const names = Object.keys(FORCED_THROWS) as ForcedThrowName[];
const name = "forces-three-quarter-fastball";
const by: Pitcher3D = { throws: "R", movement: 0, heightCm: 187 };
const speedOf = ({ x, y, z }: { x: number; y: number; z: number }) => Math.hypot(x, y, z);

interface Aim {
  x?: number;
  y?: number;
  pace?: number;
}

const flown = (name: ForcedThrowName, { x = 0, y = 0, pace = 1 }: Aim = {}) => {
  const thrown = forcedDelivery(name, { spot: { x, y }, pace }, by);
  const { release, spin, speed, spot } = thrown;
  const { kind } = FORCED_THROWS[name];
  const flight = { kind, speed, spot, release, spin, arrives: 0, seen: spot } as const;
  return { thrown, plate: pitchAtPlate(flight, by) };
};

describe("a pitch that muscles and fingers threw", () => {
  const aims = names.flatMap((thrown) =>
    [
      { x: -1.7, y: 0 },
      { x: 0, y: 0.8 },
      { x: 0.6, y: -0.8 },
    ].map((aim) => [thrown, aim] as const),
  );
  it.each(aims)("%s comes to %j because he faces and bends that way", (name, aim) => {
    const { thrown, plate } = flown(name, aim);
    const { velocity, spin } = FORCED_THROWS[name];
    // The way it leaves the hand is the throw's own, and nothing bent it on the way.
    const { releaseVelocity } = plate;
    expect(speedOf(releaseVelocity)).toBeCloseTo(Math.hypot(...velocity), 3);
    expect(plate.position.x).toBeCloseTo(aim.x * 0.2525, 2);
    expect(thrown.spot.y).toBeCloseTo(aim.y, 2);
    expect(Math.hypot(...thrown.spin)).toBeCloseTo(Math.hypot(...spin), 1);
    // Two or three degrees at most: he bends, he doesn't throw another way.
    const downward = (y: number, all: number) => Math.asin(-y / all);
    const bow =
      downward(releaseVelocity.y, speedOf(releaseVelocity)) -
      downward(velocity[1], Math.hypot(...velocity));
    expect(Math.abs(bow)).toBeLessThan(0.055);
  });

  it("comes faster and with more spin from a stronger arm, and still where he throws it", () => {
    const [weak, strong] = [0.93, 1.05].map((pace) => flown(name, { x: 0.3, y: 0.5, pace }).thrown);
    expect(strong!.speed / weak!.speed).toBeCloseTo(1.05 / 0.93, 3);
    expect(Math.hypot(...strong!.spin) / Math.hypot(...weak!.spin)).toBeCloseTo(1.05 / 0.93, 2);
    expect(strong!.spot.y).toBeCloseTo(weak!.spot.y, 2);
  });

  it("moves as its arm slot has it: from over the top up, from the side to his arm side", () => {
    // Air pushes a ball the way its front turns, so how it spins says where it will go.
    const moved = (form: ForcedThrowName) => {
      const { spin, velocity: v } = leavesHand(form, { throws: "R", facing: 0 });
      const speed = speedOf(v);
      const along = (spin.x * v.x + spin.y * v.y + spin.z * v.z) / speed;
      const all = speedOf(spin);
      // The push: spin times the line of flight.
      const up = (spin.z * v.x - spin.x * v.z) / speed;
      const armSide = (spin.z * v.y - spin.y * v.z) / speed;
      const pushes = Math.hypot(up, armSide);
      return {
        up: up / pushes,
        armSide: armSide / pushes,
        ofItsSpin: Math.sqrt(1 - (along / all) ** 2),
      };
    };
    const [over, side] = [moved("forces-overhand-fastball"), moved("forces-sidearm-fastball")];
    expect(over.up).toBeGreaterThan(0.95);
    expect(Math.abs(over.armSide)).toBeLessThan(0.3);
    expect(side.armSide).toBeGreaterThan(0.8);
    expect(side.up).toBeLessThan(0.55);
    // The rest turns like a bullet and moves nothing; for the majors' fastballs that is about a tenth.
    for (const { ofItsSpin } of [over, side]) expect(ofItsSpin).toBeGreaterThan(0.85);
  });

  it("lets every pitcher hold it his own way, always the same, as fast and from the same place", () => {
    const ids = Array.from({ length: 300 }, (_, i) => `pitcher-${i}`);
    for (const form of names) {
      const learned = leavesHand(form, { throws: "R", facing: 0 });
      const own = (id: string, movement: number) =>
        leavesHand(form, { throws: "R", facing: 0, gripper: { id, movement } });
      for (const id of ids.slice(0, 40)) {
        const his = own(id, 0);
        expect(own(id, 0)).toEqual(his);
        const [a, b] = [his.at, learned.at];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.021);
        expect(speedOf(his.velocity) / speedOf(learned.velocity)).toBeCloseTo(1, 2);
        // More movement never means less spin across the flight.
        const across = [-20, -8, 0, 8, 20].map((n) => own(id, n).spin);
        const pushes = across.map(({ x, y }) => Math.hypot(x, y));
        expect(pushes).toEqual([...pushes].sort((p, q) => p - q));
      }
    }
    const spins = ids.map((id) => {
      const faced = { throws: "R", facing: 0, gripper: { id, movement: 0 } } as const;
      return speedOf(leavesHand("forces-three-quarter-fastball", faced).spin);
    });
    expect(new Set(spins).size).toBeGreaterThan(2);
  });

  it("gives every pitcher an arm of his own, most of them three-quarter and few from far below", () => {
    const ids = Array.from({ length: 3000 }, (_, i) => `pitcher-${i}`);
    const share = (form: string) => ids.filter((id) => armFormOf(id) === form).length / ids.length;
    expect(share("three-quarter")).toBeGreaterThan(0.6);
    expect(share("overhand")).toBeGreaterThan(0.08);
    expect(share("sidearm")).toBeGreaterThan(0.03);
    expect(share("submarine")).toBeGreaterThan(0.005);
    expect(share("submarine")).toBeLessThan(0.05);
    for (const id of ids.slice(0, 100))
      for (const kind of PITCH_KINDS)
        expect(FORCED_THROWS[forcedThrowOf(id, kind)].kind).toBe(kind);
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
