import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { playUntil } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { distance, film, isShown, label, pairsOf } from "./games.testHelper";

/**
 * Reported: empty dugouts, also behind a pinch hitter walking out. Found in review: he got up out of
 * a teammate who had already taken his seat. Eight games from 42 on, in two halves.
 */
it.each([
  [42, "realistic", 12],
  [46, "realistic", 12],
  [1, "realistic", 9],
  [1, "brisk", 9],
] as const)(
  "a pinch hitter leaves a full dugout, past everybody, games from %i, %s",
  async (seed, pacing, count) => {
    const wanted = ({ kind }: { kind: string }) => kind === "pinch_hitter";
    const pairs = playUntil(seed, { wanted, count }).flatMap((events) =>
      pairsOf(events, [[count, wanted]]),
    );
    const problems = new Set<string>();
    let seated = 0;
    let visits = 0;
    for (const pair of pairs) {
      await takeTurn();
      const [earlier, script] = film(pair, pacing);
      const { event } = script;
      if (event.kind !== "pinch_hitter") continue;

      for (const { kind, t } of script.shots) {
        if (kind !== "dugout") continue;
        visits++;
        const inside = script.actors.filter(
          ({ role, team, visible }) =>
            role.startsWith("bench_") &&
            team === event.battingTeam &&
            visible[0] <= t &&
            visible[1] > t + 0.5,
        );
        expect(inside.length, label(script, "dugout", t)).toBeGreaterThanOrEqual(5);
      }

      const sat = earlier.actors.some(
        ({ role, playerId }) => role.startsWith("bench_") && playerId === event.inId,
      );
      if (sat) seated++;
      const hitter = script.actors.find(({ playerId }) => playerId === event.inId)!;
      const others = script.actors.filter((track) => track !== hitter);
      for (let t = 0; t < script.duration; t += 0.1)
        for (const other of others)
          if (
            isShown(hitter, t) &&
            isShown(other, t) &&
            distance(sampleRoot(other, t).at, sampleRoot(hitter, t).at) < 0.45
          )
            problems.add(label(script, other.role, t));
    }
    expect(visits).toBeGreaterThan(0);
    expect(seated).toBeGreaterThan(2);
    expect([...problems]).toEqual([]);
  },
  60_000,
);
