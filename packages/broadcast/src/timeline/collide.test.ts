import type { Track } from "@blipit/engine";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActorDraft } from "./actorDraft";
import { collide, runnersStepAround } from "./collide";
import { spotOn, type Stop, wayOf } from "./followTrack";

vi.mock("./recordedBall", (): Pick<typeof import("./recordedBall"), "TICKS"> => ({ TICKS: 50 }));
vi.mock(
  "./fielding",
  (): Pick<typeof import("./fielding"), "bagSpot"> => ({
    bagSpot: (bag) =>
      (
        [
          [20, 0],
          [20, 20],
          [0, 20],
          [0, 0],
        ] as const satisfies readonly GroundPoint[]
      )[bag],
  }),
);
vi.mock(
  "./followTrack",
  (): Pick<typeof import("./followTrack"), "spotOn" | "wayOf"> => ({
    spotOn: vi.fn(),
    wayOf: vi.fn(),
  }),
);
vi.mock(
  "./keepApart",
  (): Pick<typeof import("./keepApart"), "headingChange" | "spotAt"> => ({
    headingChange: () => 0,
    spotAt: () => [0, 0],
  }),
);

const actor = (id: string, role: ActorTrack["role"]) => {
  const track: ActorTrack = {
    role,
    team: 0,
    playerId: id,
    physique: { height: 1, heavy: 0, lean: 0, power: 0 },
    throws: "R",
    path: [0, 1, 2, 3, 4, 5].map((t) => ({ t, at: [0, 0], yaw: t < 2 ? 3 : -3 })),
    segments: [],
    reaches: [],
    equipment: { glove: "field", head: "cap" },
    visible: [0, 5],
  };
  return { track, where: vi.fn<ActorDraft["where"]>().mockReturnValue({ at: [0, 0], yaw: 0.8 }) };
};
const cast = (...actors: ReturnType<typeof actor>[]) => ({
  actors: new Map(actors.map((a) => [a.track.role, a])),
});
const recorded: Track = { every: 1, from: 0, who: [], rows: [] };
const fall = {
  n: 2,
  pitchNo: 1,
  type: "fell",
  who: "a",
  by: "b",
  tick: 50,
  stands: 150,
  push: [-4, 1],
} satisfies RecordedStep;
const places: Stop[] = [
  { t: 1, at: [5, 0] },
  { t: 2, at: [10, 0.6] },
  { t: 3, at: [15, 0] },
];

describe("putting a player's path on the engine clock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(wayOf).mockReturnValue(places);
    vi.mocked(spotOn).mockImplementation((_way, t) => [t - 1, 0]);
  });

  it("follows the standing turn up to the approach for a later slide", () => {
    const a = actor("a", "runner_2");
    vi.mocked(wayOf).mockReturnValue([...places, { t: 5, at: [18, 0] }]);
    const track: Track = {
      ...recorded,
      slides: [{ runner: "a", bag: 4, kind: "feet", start: 200, way: 1, points: [] }],
    };
    const touch = { n: 3, pitchNo: 1, type: "touched", runner: "a", bag: 3, tick: 175 } as const;
    collide(cast(a), { track, steps: [fall, touch, { ...touch, n: 4, bag: 4, tick: 230 }] }, 0);
    expect(a.track.standingPlant).toEqual({ bag: 2, at: 3.5, through: true });
    expect(a.track.path.find((k) => k.t === 3.5)?.at).toEqual([2.5, 0]);
    expect(a.track.path.find((k) => k.t === 4)?.at).toEqual([0, 0]);
  });

  it("records the incoming velocity and holds only the faller's facing through recovery", () => {
    const a = actor("a", "batter"),
      b = actor("b", "SS");
    collide(cast(a, b), { track: recorded, steps: [fall] }, 1);
    expect(a.track.knockedDown).toEqual([
      { t: 2, until: 4, push: [-4, 1], velocity: [expect.closeTo(1, 8), 0] },
    ]);
    expect(a.where).toHaveBeenCalledWith(2);
    expect(a.track.path.find((k) => k.t === 3)).toMatchObject({ at: [2, 0], yaw: 0.8 });
    expect(b.track.path.find((k) => k.t === 2)?.at).toEqual([1, 0]);
    expect(b.track.knockedDown).toBeUndefined();
    expect(b.where).not.toHaveBeenCalled();
    expect(b.track.path.at(-1)?.at).toEqual([0, 0]);
  });

  it.each([
    { kind: "constant", tick: 200, moving: false },
    { kind: "moving", tick: 200, moving: true },
    { kind: "shortened by glove targets", tick: 115, moving: true },
    { kind: "too short after bat contact", tick: 35, moving: true },
    { kind: "too short even from the first key", tick: 10, moving: true },
  ])("bounds every step of the correction for a gap that is $kind", ({ kind, tick, moving }) => {
    const a = actor("a", "SS");
    const t = 1 + tick / 50;
    const until = 1 + (tick + 50) / 50;
    const targets = kind === "shortened by glove targets" ? [1.2, 6.4] : [];
    for (const when of targets)
      a.track.reaches.push({ t: when, hand: "glove", target: [0, 1, 0], ease: 0.2 });
    // The player stands still on the original path. Only the correction
    // moves him. The recorded path can keep moving outside the fall.
    vi.mocked(spotOn).mockImplementation((_way, now) => [
      1.8 + (moving ? 4 * Math.max(t - now, now - until, 0) : 0),
      2.4,
    ]);
    collide(cast(a), { track: recorded, steps: [{ ...fall, tick, stands: tick + 50 }] }, 1);
    const { path } = a.track;
    const at = (when: number) => path.find((key) => key.t === when)!.at;
    expect(at(t)).toEqual([1.8, 2.4]);
    expect(at(until)).toEqual([1.8, 2.4]);
    expect(a.track.knockedDown?.[0]).toMatchObject({ t, until });
    expect(Math.hypot(...at(0))).toBeCloseTo(Math.max(0, 3 - 1.5 * t), 8);
    expect(Math.hypot(...path.at(-1)!.at)).toBeCloseTo(0, 8);
    for (const when of targets) expect(Math.hypot(...at(when))).toBeCloseTo(0, 8);
    for (let i = 1; i < path.length; ++i) {
      const [p, q] = [path[i - 1], path[i]];
      const metres = Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]);
      expect(metres).toBeLessThanOrEqual(1.5 * (q.t - p.t) + 1e-8);
    }
  });

  it("applies one correction per player when both fall at the same instant", () => {
    const a = actor("a", "runner_2");
    const b = actor("b", "3B");
    const other = { ...fall, who: "b", by: "a", stands: 125 };
    collide(cast(a, b), { track: recorded, steps: [fall, other] }, 1);
    expect(wayOf).toHaveBeenCalledTimes(2);
    expect(a.track.knockedDown).toMatchObject([{ t: 2, until: 4 }]);
    expect(b.track.knockedDown).toMatchObject([{ t: 2, until: 3.5 }]);
    for (const player of [a, b]) {
      expect(player.track.path.find((key) => key.t === 2)?.at).toEqual([1, 0]);
      expect(player.track.path.find((key) => key.t === 3)?.at).toEqual([2, 0]);
    }
  });

  it("does not invent a fall if a reopened track has no samples for the player", () => {
    const a = actor("a", "batter");
    const path = a.track.path;
    vi.mocked(wayOf).mockReturnValue([]);
    collide(
      cast(a),
      {
        track: recorded,
        steps: [{ n: 1, pitchNo: 1, type: "touched", runner: "a", bag: 1, tick: 20 }, fall],
      },
      1,
    );
    expect(a.track.path).toBe(path);
    expect(a.track.knockedDown).toBeUndefined();
  });

  it("keeps a recorded turn between two planned stretches out of the overlay", () => {
    const a = { ...actor("a", "batter"), followed: [{ from: 2, until: 4 }] };
    vi.mocked(wayOf).mockReturnValue([
      { t: 0, at: [5, 0] },
      { t: 0.5, at: [6, 0.5] },
      { t: 1, at: [7, 0] },
      { t: 2, at: [8, 0.6] },
      { t: 3, at: [10, 0.8] },
      { t: 4, at: [12, 0.6] },
      { t: 4.1, at: [13, 0] },
      { t: 4.5, at: [14, 0.4] },
      { t: 5, at: [15, 0] },
    ]);
    a.track.path = [0, 0.5, 1, 2, 3, 4, 4.1, 4.5, 5].map((t) => ({
      t,
      at: [10, t === 3 ? 0.8 : 0],
    }));
    vi.mocked(spotOn).mockImplementation((way, t) => way.find((s) => s.t === t)?.at ?? [0, 0]);
    runnersStepAround(cast(a), recorded, 0);
    const z = (t: number) => a.track.path.find((k) => k.t === t)!.at[1];
    expect([z(0.5), z(3), z(4.5)]).toEqual([0.5, 0.8, 0.4]);
  });

  it("resumes the lane between two slides without adding to a recovery or followed run", () => {
    const a = { ...actor("a", "runner_1"), followed: [{ from: 2.2, until: 2.4 }] };
    a.track.segments.push(
      { motion: "slide_feet", t0: 0.9, t1: 1.6, offset: 0, params: { side: "R" } },
      { motion: "slide_hook", t0: 3.9, t1: 4.5, offset: 0, params: { side: "R" } },
    );
    const times = [0.5, 1, 1.5, 1.7, 2, 2.1, 2.3, 2.5, 3, 3.5, 4, 4.5, 5];
    const offsets = [0, 0.3, 0.4, 0, 0.5, 0, 0.5, 0, 0.6, 0, 0.6, 0.7, 0];
    a.track.path = times.map((t) => ({ t, at: [8, 0] }));
    vi.mocked(wayOf).mockReturnValue(times.map((t, i) => ({ t, at: [8, offsets[i]] })));
    vi.mocked(spotOn).mockImplementation((way, t) => way.find((row) => row.t === t)?.at ?? [0, 0]);
    runnersStepAround(
      cast(a),
      {
        ...recorded,
        slides: [
          {
            runner: "a",
            start: 50,
            bag: 2,
            way: 1,
            kind: "feet",
            contact: 55,
            points: [[60, 0, 0]],
          },
          {
            runner: "a",
            start: 200,
            bag: 3,
            way: 1,
            kind: "hook",
            contact: 215,
            retouch: 228,
            points: [[218, 0, 0]],
          },
        ],
      },
      0,
    );
    expect(times.map((t) => a.track.path.find((key) => key.t === t)!.at[1])).toEqual([
      0, 0, 0, 0, 0.5, 0, 0, 0, 0.6, 0, 0, 0, 0,
    ]);
  });

  it("adds the sideways step between bases once, excluding the slide and fielders", () => {
    const a = actor("a", "batter"),
      b = actor("b", "SS");
    const original = b.track.path;
    vi.mocked(spotOn).mockImplementation((way, t) => way.find((s) => s.t === t)?.at ?? [0, 0]);
    runnersStepAround(cast(a, b), recorded, 1);
    expect(a.track.path.find((k) => k.t === 2)?.at).toEqual([0, 0.6]);
    expect(b.track.path).toBe(original);
    expect(wayOf).toHaveBeenCalledTimes(1);
    const sliding = actor("a", "batter");
    const before = sliding.track.path;
    runnersStepAround(
      cast(sliding),
      {
        ...recorded,
        slides: [{ runner: "a", start: 50, bag: 1, kind: "feet", way: 1, points: [] }],
      },
      1,
    );
    expect(sliding.track.path).toBe(before);
  });
});
