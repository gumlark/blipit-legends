import { describe, expect, it } from "vitest";

import type { SaveRecord } from "@storage/types";
import { PLAYABLE_SNAPSHOT } from "@test/helpers/oldSaves";

import { isTooOldToPlay, saveToPushOut } from "./saveAge";

const save = (id: string, updatedAt: number, change: Partial<SaveRecord> = {}) =>
  ({ id, updatedAt, stateSnapshot: PLAYABLE_SNAPSHOT, ...change }) as SaveRecord;
const early = {
  stateSnapshot: {
    ...PLAYABLE_SNAPSHOT,
    state: { ...PLAYABLE_SNAPSHOT.state, lineupOrder: [[], []] as [string[], string[]] },
  },
};

describe("isTooOldToPlay", () => {
  it.each([
    ["a save that can be converted", save("a", 1), false],
    ["one that doesn't say who plays", save("a", 1, early), true],
    ["an empty one", save("a", 1, { stateSnapshot: undefined }), true],
    ["a game on this engine", save("a", 1, { onEngine: true, stateSnapshot: undefined }), false],
  ])("knows %s", (_, record, expected) => expect(isTooOldToPlay(record)).toBe(expected));
});

describe("saveToPushOut", () => {
  const playable = [save("a", 4), save("b", 3), save("c", 5)];
  const old = save("old", 1, early);

  it("is the one played longest ago", () => expect(saveToPushOut(playable)?.id).toBe("b"));
  it("is never one that is too old to play, which takes no room either", () => {
    expect(saveToPushOut([...playable, old])?.id).toBe("b");
    expect(saveToPushOut([...playable.slice(1), old])).toBeNull();
  });
});
