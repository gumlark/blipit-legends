import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { canFall } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { throwOffMask } from "./maskOff";
import type { ScriptDraft } from "./scriptDraft";

vi.mock("@blipit/scene3d/timeline/headgear", async (original) => ({
  ...(await original<typeof import("@blipit/scene3d/timeline/headgear")>()),
  canFall: vi.fn<() => boolean>(),
}));

beforeEach(() => {
  vi.mocked(canFall).mockReturnValue(true);
});

/** Somebody who stands there all the while. */
const standingAt = (at: GroundPoint): ActorTrack =>
  ({
    path: [{ t: 0, at, yaw: Math.PI }],
    visible: [0, 20],
    segments: [],
    reaches: [],
    equipment: { head: "cap" },
  }) as unknown as ActorTrack;

const PLATE: GroundPoint = [0, 1.5];
/** A catcher who gets up from his crouch and catches a pop fly five seconds in. */
const catcher = (headgear?: ActorTrack["headgear"]): ActorTrack => ({
  ...standingAt(PLATE),
  segments: [
    { motion: "catcher_crouch", t0: 0, t1: 2 },
    { motion: "field_catch_high", t0: 3, t1: 6 },
  ] as ActorTrack["segments"],
  reaches: [{ hand: "glove", t: 5 }] as ActorTrack["reaches"],
  equipment: { head: "mask" } as ActorTrack["equipment"],
  throws: "R",
  headgear,
});

/** What he does with it when these others stand about. */
const throwPast = (others: GroundPoint[], headgear?: ActorTrack["headgear"]) => {
  const track = catcher(headgear);
  const standing = others.map((at, i) => [`ump_${i}`, { track: standingAt(at) }] as const);
  const actors = new Map<string, unknown>([["C", { track, reach: () => {} }], ...standing]);
  throwOffMask({ actors } as unknown as ScriptDraft);
  return track.headgear;
};

describe("where the mask goes", () => {
  it("goes to the side, and never flies through somebody on its way", () => {
    const to = throwPast([])!.thrown!.toward!;
    expect(Math.hypot(to[0] - PLATE[0], to[1] - PLATE[1])).toBeGreaterThan(1);
    const halfway: GroundPoint = [(PLATE[0] + to[0]) / 2, (PLATE[1] + to[1]) / 2];
    const around = throwPast([halfway])!.thrown!.toward!;
    expect(Math.hypot(around[0] - to[0], around[1] - to[1])).toBeGreaterThan(0.5);
    // With people on every side he keeps it on.
    const ring = Array.from({ length: 12 }, (_, i): GroundPoint => {
      const angle = (i / 12) * 2 * Math.PI;
      return [PLATE[0] + 1.1 * Math.sin(angle), PLATE[1] + 1.1 * Math.cos(angle)];
    });
    expect(throwPast(ring)).toBeUndefined();
  });

  it("stays on when he has only just put it on again", () => {
    const fetched = { lies: { at: [2, 0, 3], turn: [0, 0, 0, 1] }, taken: 3, on: 6 } as const;
    expect(throwPast([], fetched)).toBe(fetched);
  });
});
