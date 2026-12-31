import { canFall } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loseCap } from "./capOff";
import type { ScriptDraft } from "./scriptDraft";

vi.mock("@blipit/scene3d/timeline/headgear", async (original) => ({
  ...(await original<typeof import("@blipit/scene3d/timeline/headgear")>()),
  canFall: vi.fn<() => boolean>(),
}));

beforeEach(() => {
  vi.mocked(canFall).mockReturnValue(true);
});

describe("a pitcher who throws his cap off", () => {
  /** The same pitch by so many, and those who lose it. */
  const throwIt = (
    more: Partial<PitchEvent> = {},
    worn: Partial<ActorTrack> = {},
    thrownAt = 10,
  ): ActorTrack[] =>
    Array.from({ length: 4000 }, (_, i) => {
      const track = { equipment: { head: "cap" }, ...worn, playerId: `pitcher-${i % 400}` };
      const draft = { thrownAt, actors: new Map([["P", { track }]]) };
      loseCap(draft as unknown as ScriptDraft, { seq: i, ...more } as PitchEvent);
      return track as ActorTrack;
    }).filter(({ headgear }) => headgear?.thrown);

  it("does so now and then, just before the ball is at the plate", () => {
    const tracks = throwIt();
    // One in 25 wears a loose one, and loses it on one pitch in 15.
    expect(tracks.length).toBeGreaterThan(2);
    expect(tracks.length).toBeLessThan(30);
    for (const { headgear } of tracks) expect(headgear!.thrown!.t).toBeCloseTo(9.7);
  });

  it("keeps it on when he has only just put it on again, and when the inning is over", () => {
    expect(
      throwIt({}, { headgear: { lies: { at: [0, 0, 0], turn: [0, 0, 0, 1] }, taken: 1, on: 3 } }),
    ).toEqual([]);
    expect(throwIt({ endsHalf: true })).toEqual([]);
  });

  it("keeps it on when he throws so soon that a slow phone couldn't work out the fall", () => {
    expect(throwIt({}, {}, 6)).toEqual([]);
  });

  it("keeps it on as long as there is no physics to let it fall", () => {
    vi.mocked(canFall).mockReturnValue(false);
    expect(throwIt()).toEqual([]);
  });
});
