import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { playRestlessly, trySubstitution } from "@test/helpers/restlessManager";

/*
 * No order gets lost (FR-17). A few games here; scripts/engine/no-lost-order.ts plays the
 * 10,000 that the requirement asks for.
 */
const GAMES = 4;

describe("a restless manager", () => {
  it("waits for the third batter and can still bring in the same reliever", () => {
    const game = startEngineGame(4);
    const faced = (count: number) =>
      game.arrange((now) => {
        now.teams[1].battersFaced = count;
      });
    const firstAvailableArm = () => 0;
    faced(3);
    expect(trySubstitution(game, 1, firstAvailableArm)).toBe(true);
    const before = faced(1);
    expect(before.pitcherMinimumRemaining?.[1]).toBe(2);
    expect(trySubstitution(game, 1, firstAvailableArm)).toBeNull();

    // A stale selection sent anyway must be refused, without queuing it for later.
    const stale = { teamIdx: 1, kind: "pitcher", pitcherIdx: 2 };
    expect(game.send({ type: "make_substitution", payload: stale })).toBe(before);
    expect(game.session().running.game.waiting).toEqual([]);
    expect(faced(3).activePitcherIdx[1]).toBe(1);
    expect(trySubstitution(game, 1, firstAvailableArm)).toBe(true);
    expect(game.view().activePitcherIdx[1]).toBe(2);
  });

  it("loses no order", () => {
    const lost: string[] = [];
    let orders = 0;
    for (let seed = 1; seed <= GAMES; seed++) orders += playRestlessly(seed, lost);
    expect(lost).toEqual([]);
    expect(orders).toBeGreaterThan(GAMES * 10);
  }, 60_000);
});
