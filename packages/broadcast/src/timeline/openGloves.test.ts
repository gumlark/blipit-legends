import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { planDive } from "@blipit/scene3d/motion/diveGlove";
import { gloveBend, openBy, openingTo } from "@blipit/scene3d/motion/reach";
import type { BodyPose } from "@blipit/scene3d/motion/types";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment, ReachConstraint } from "@blipit/scene3d/timeline/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { openGloves, openTo } from "./openGloves";

vi.mock(
  "@blipit/scene3d/timeline/sampling",
  (): Partial<typeof import("@blipit/scene3d/timeline/sampling")> => ({ sampleActor: vi.fn() }),
);
vi.mock(
  "@blipit/scene3d/motion/reach",
  (): Partial<typeof import("@blipit/scene3d/motion/reach")> => ({
    gloveBend: vi.fn(),
    openBy: vi.fn(),
    openingTo: vi.fn(),
  }),
);

vi.mock(
  "@blipit/scene3d/motion/diveGlove",
  (): Pick<typeof import("@blipit/scene3d/motion/diveGlove"), "planDive"> => ({
    planDive: vi.fn(),
  }),
);

/** Radians that he is turned round. */
let yaw: number;
/** Radians that the wrist bends for each radian that the forearm turns. */
let strain: number;

/* A simple arm: the pocket looks along the ground, as many radians round as the forearm is turned.
 * Its best way there goes all the way round, as a real arm sometimes does. */
const looking = (angle: number): Vec3 => [Math.sin(angle), 0, Math.cos(angle)];
const ROUND = 2 * Math.PI;
beforeEach(() => {
  [yaw, strain] = [0, 0];
  vi.mocked(sampleActor).mockImplementation(
    () => ({ pose: {}, root: { yaw } }) as ReturnType<typeof sampleActor>,
  );
  vi.mocked(openingTo).mockImplementation((_, [x, , z]) => {
    const turn = Math.atan2(x, z);
    return { elbow: 0, turn: turn > 0.3 ? turn - ROUND : turn, bend: 0 };
  });
  vi.mocked(openBy).mockImplementation((_, { turn }) => {
    const palm = looking(turn);
    return { palmL: palm, palmR: palm, turned: turn } as unknown as BodyPose;
  });
  vi.mocked(gloveBend).mockImplementation((pose) =>
    Math.max(0, strain * (pose as unknown as { turned: number }).turned),
  );
});

const glove = (t: number, target: Vec3 | null = [0, 1, 0]): ReachConstraint => ({
  t,
  hand: "glove",
  target,
  ease: 0.25,
});
const catcher = (reaches: ReachConstraint[], motion = "field_catch_chest") => {
  const track = {
    throws: "R",
    reaches,
    equipment: { glove: "field" },
    segments: [{ t0: 0, motion }],
  } as unknown as ActorTrack;
  return { track, actors: new Map([["1B" as const, { track }]]) };
};
/** A ball thrown to him from that side, held from 2 on. */
const thrownFrom = (angle: number, hand: "glove" | "throwing" = "glove"): BallSegment[] => {
  const [x, , z] = looking(angle);
  return [
    flight(1, 2, [x * 30, 1, z * 30], [0, 1, 0]),
    { t0: 2, t1: 3, kind: "held", by: "1B", hand },
  ];
};

describe("a glove that catches a ball", () => {
  it("plans the forearm once for a diving catch and keeps a deflection on its exact opening", () => {
    const grip = { elbow: 0.3, turn: 1.2, flex: -0.4, wear: "glove" } as const;
    vi.mocked(planDive).mockReturnValue(grip);
    const caught = glove(2);
    const { actors, track } = catcher([caught], "field_dive");
    openGloves(actors, thrownFrom(0));
    expect(caught.diveGrip).toBe(grip);
    expect(caught.opens).toBeUndefined();
    expect(planDive).toHaveBeenCalledTimes(1);
    const out = glove(2.04);
    track.reaches.push(out);
    openTo(actors, [{ by: "1B", t: 2, toward: looking(0), until: 2.04 }]);
    expect(caught.diveGrip).toBeUndefined();
    expect(caught.opens).toBeDefined();
    expect(out.opens).toBeDefined();
  });

  it("is open to where the ball comes from, as he sees it", () => {
    yaw = 0.5;
    const { track, actors } = catcher([glove(2)]);
    openGloves(actors, thrownFrom(0.2));
    expect(track.reaches).toHaveLength(1);
    expect(track.reaches[0].opens!.turn).toBeCloseTo(0.2 - 0.5, 1);
  });

  it("only opens when its movement brings it to the ball without a reach", () => {
    const { track, actors } = catcher([{ ...glove(2), hand: "throwing" }, glove(1)]);
    openGloves(actors, thrownFrom(0.2));
    expect(track.reaches).toHaveLength(3);
    expect(track.reaches[2]).toMatchObject({ t: 2, hand: "glove", target: null });
    expect(track.reaches[2].opens!.turn).toBeCloseTo(0.2, 1);
    expect(track.reaches[1].opens).toBeUndefined();
  });

  it("is left alone when the bare hand has the ball, or for a ball that doesn't come flying", () => {
    const { track, actors } = catcher([glove(2)]);
    openGloves(actors, thrownFrom(0.2, "throwing"));
    const [, held] = thrownFrom(0.2);
    openGloves(actors, [held]);
    openGloves(actors, [{ t0: 1, t1: 2, kind: "roll", from: [9, 0, 9], to: [0, 0, 0] }, held]);
    expect(track.reaches).toEqual([glove(2)]);
  });

  it("stays open the same way for a tag right after a catch on the run", () => {
    const { track, actors } = catcher([glove(2), glove(2.2), glove(2.3)], "field_catch_run");
    openGloves(actors, thrownFrom(0.2));
    const [caught, tag, later] = track.reaches;
    expect(tag.opens).toBe(caught.opens);
    expect(later.opens).toBeUndefined();
  });

  it("is free to turn for a tag when he stands", () => {
    const { track, actors } = catcher([glove(2), glove(2.2)]);
    openGloves(actors, thrownFrom(0.2));
    expect(track.reaches[1].opens).toBeUndefined();
  });
});

describe("a glove that turns on with the ball in it", () => {
  const turnOn = (after: number) => {
    const { track, actors } = catcher([glove(2), glove(2.4)]);
    openTo(actors, [{ by: "1B", t: 2, toward: looking(0.2), until: 2.4, after: looking(after) }]);
    return track.reaches.map(({ opens }) => opens!.turn);
  };

  it("goes on from where it is, not round the other way", () => {
    const [first, then] = turnOn(1);
    expect(first).toBeCloseTo(0.2, 1);
    // Nearly there is as good as there.
    expect(then).toBeGreaterThan(0.8);
    expect(then).toBeLessThan(1.05);
  });

  it("goes the other way round when the wrist doesn't bend so far", () => {
    strain = 3;
    const [first, then] = turnOn(1);
    expect(first).toBeCloseTo(0.2, 1);
    expect(then).toBeCloseTo(1 - ROUND, 5);
  });
});
