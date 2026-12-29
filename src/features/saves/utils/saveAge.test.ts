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

const { state } = PLAYABLE_SNAPSHOT;
const earlyLeague = {
  stateSnapshot: {
    ...early.stateSnapshot,
    state: { ...early.stateSnapshot.state, gameInstanceId: "sg_1" },
  },
};
const short = {
  stateSnapshot: {
    ...PLAYABLE_SNAPSHOT,
    state: {
      ...state,
      lineupOrder: [state.lineupOrder[0].slice(0, 8), state.lineupOrder[1]] as [string[], string[]],
      rosterBench: [[], []] as [string[], string[]],
    },
  },
};
const [away] = state.teams;
const both = new Set(state.teams);
const none = new Set<string>();

describe("isTooOldToPlay", () => {
  it.each([
    ["a save that can be converted", save("a", 1), none, false],
    ["one without its players or its teams", save("a", 1, early), none, true],
    ["one with only one of its teams here", save("a", 1, early), new Set([away]), true],
    ["one with both of its teams here", save("a", 1, early), both, false],
    ["one when the teams couldn't be read", save("a", 1, early), null, false],
    ["one of a league game, which stays in its season", save("a", 1, earlyLeague), both, true],
    ["one with too few hitters", save("a", 1, short), both, true],
    ["an empty one", save("a", 1, { stateSnapshot: undefined }), both, true],
    [
      "a game on this engine",
      save("a", 1, { onEngine: true, stateSnapshot: undefined }),
      none,
      false,
    ],
  ])("knows %s", (_, record, teamIds, expected) =>
    expect(isTooOldToPlay(record, teamIds)).toBe(expected),
  );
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
