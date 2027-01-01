import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment, Cue } from "@blipit/scene3d/timeline/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { comesDown, LONGER, outOfReach } from "./comesDown";

vi.mock(
  "@blipit/scene3d/timeline/sampling",
  (): Partial<typeof import("@blipit/scene3d/timeline/sampling")> => ({ sampleActor: vi.fn() }),
);
vi.mock(
  "@blipit/scene3d/motion",
  (): Partial<typeof import("@blipit/scene3d/motion")> => ({
    jointsOf: vi.fn(),
  }),
);

/** As high as this man's glove gets, in metres. */
let highest: number;
/** Metres that his arm loses for each metre the ball goes on sideways. */
let sideways: number;
const CAUGHT = 4;
const AT: Vec3 = [30, 2.6, -40];

type Pose = ReturnType<typeof sampleActor>["pose"];
beforeEach(() => {
  [highest, sideways] = [2.5, 0];
  vi.mocked(sampleActor).mockImplementation(({ reaches }) => {
    const hand = reaches[0].target!;
    return { pose: { handL: hand, handR: hand } as Pose, scale: 1 } as ReturnType<
      typeof sampleActor
    >;
  });
  vi.mocked(jointsOf).mockImplementation(({ handL: [x, y, z] }) => {
    const drawn: Vec3 = [x - sideways * Math.abs(x - AT[0]), Math.min(y, highest), z];
    return { hand_l: drawn, hand_r: drawn } as ReturnType<typeof jointsOf>;
  });
});

interface Ball {
  from?: Vec3;
  /** Seconds in the air. */
  flies?: number;
  /** Seconds in the glove. */
  held?: number;
}
/** A ball that comes to a glove at `AT`. */
const play = ({ from = [20, 20, -30], flies = 2, held = 1 }: Ball = {}) => {
  const track = {
    throws: "R",
    reaches: [{ t: CAUGHT, hand: "glove", target: AT, ease: 0.25 }],
  } as unknown as ActorTrack;
  const ball: BallSegment[] = [
    flight(CAUGHT - flies, CAUGHT, from, AT),
    { t0: CAUGHT, t1: CAUGHT + held, kind: "held", by: "CF", hand: "glove" },
  ];
  const cues = [
    { kind: "sound", sound: "glove_pop", t: CAUGHT },
    { kind: "sound", sound: "bat_solid", t: CAUGHT },
    { kind: "sound", sound: "glove_pop", t: 1 },
  ] as unknown as Cue[];
  const before = structuredClone({ track, ball, cues });
  comesDown(new Map([["CF", { track }]]), ball, cues);
  return { track, ball, cues, before };
};

describe("a ball that comes down to somebody whose arm is shorter", () => {
  it("falls on into the glove, and the sound goes with it", () => {
    const { track, ball, cues, before } = play();
    const [comes, held] = ball;
    const [reach] = track.reaches;
    expect(held.t0).toBeGreaterThan(CAUGHT);
    expect(held.t0).toBeLessThan(CAUGHT + LONGER);
    expect(comes.t1).toBe(held.t0);
    expect(reach.t).toBe(held.t0);
    expect(reach.target![1]).toBeCloseTo(highest, 1);
    expect(reach.target).toEqual((comes as { to: Vec3 }).to);
    expect(outOfReach(track, reach.t)[1]).toBeLessThan(0.01);
    expect(cues.map(({ t }) => t)).toEqual([held.t0, CAUGHT, 1]);
    // Up to the catch it flies as it did.
    for (const t of [2.5, 3, 3.9])
      flightPosition(comes as Parameters<typeof flightPosition>[0], t).forEach((v, i) =>
        expect(v).toBeCloseTo(flightPosition(before.ball[0] as never, t)[i], 6),
      );
  });

  it("takes no longer than a picture or two each time it looks", () => {
    highest = 0;
    const { ball } = play();
    expect(ball[1].t0).toBeCloseTo(CAUGHT + 2 * LONGER, 6);
  });

  it.each<[string, () => void, Ball?]>([
    ["his glove gets there", () => void (highest = 2.6)],
    // Quick enough that it hasn't begun to fall.
    ["the ball is still rising", () => {}, { from: [20, 0, -30], flies: 0.2 }],
    ["he throws it on at once", () => {}, { held: 0.001 }],
    ["it would go by him", () => void (sideways = 5), { from: [-60, 20, -30] }],
  ])("stays as it was when %s", (_, change, thrown) => {
    change();
    const { track, ball, cues, before } = play(thrown);
    expect({ track, ball, cues }).toEqual(before);
  });
});
