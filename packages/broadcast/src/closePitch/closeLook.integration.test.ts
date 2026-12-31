import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { closeLookOf } from "./closeLook";

vi.setConfig({ hookTimeout: 300_000 });

const isPitch = (event: PlayEvent): event is PitchEvent => event.kind === "pitch";

let pitches: PitchEvent[];
beforeAll(async () => {
  pitches = (await Promise.all([3, 4].map(playEngineGame))).flat().filter(isPitch);
});

describe("what the announcers find close", () => {
  it("is some of a game's pitches, and a replay for fewer still", () => {
    const looks = pitches.map(closeLookOf).filter((look) => look !== null);
    const replays = looks.filter(({ level }) => level === "breakdown");
    // Two games.
    expect(looks.length).toBeGreaterThan(40);
    expect(looks.length).toBeLessThan(pitches.length / 4);
    expect(replays.length).toBeGreaterThan(12);
    expect(replays.length).toBeLessThan(50);
  });

  it("is the same for the same game", () => {
    for (const event of pitches) expect(closeLookOf({ ...event })).toEqual(closeLookOf(event));
  });
});
