import { describe, expect, it } from "vitest";

import type { GameEvent } from "../contract";
import { advance, createGame } from "../steps";
import { testSetup } from "../testing";

describe("over many games", () => {
  const games: GameEvent[][] = [];
  const isExtra = (e: GameEvent) => e.type === "halfStart" && e.inning > 9;
  // At least 25 games, and on until three have gone to extra innings.
  for (let seed = 1; seed <= 25 || games.filter((g) => g.some(isExtra)).length < 3; seed++) {
    if (seed > 200) throw new Error("Hardly any game goes to extra innings");
    games.push(advance(createGame(testSetup(seed, { spread: 20 })), { until: "final" }).events);
  }
  const plays = games.flat().flatMap((e) => (e.type === "playOver" ? [e] : []));

  it("there are hit batters and pitches that get away", () => {
    const results = new Set(plays.map((p) => p.ruling.batter));
    expect(results).toContain("hitByPitch");
    expect(plays.some((p) => p.away === "wildPitch")).toBe(true);
  });

  it("nobody is charged an error that cost nothing", () => {
    for (const p of plays)
      if (p.errors.length > 0 && p.ruling.batter === "out")
        expect(p.after.bases.some(Boolean) || p.ruling.runs.length > 0).toBe(true);
  });

  it("a runner starts on second in extra innings, and that run isn't earned", () => {
    const extra = games.flat().filter(isExtra);
    expect(extra.length).toBeGreaterThan(0);
    for (const e of extra) expect(e).toMatchObject({ runnerOnSecond: expect.any(String) });
    let scored = 0;
    for (const events of games) {
      let runner: string | null = null;
      for (const e of events) {
        if (e.type === "halfStart") runner = e.runnerOnSecond;
        if (e.type === "changed" && e.out === runner && !e.stays) runner = e.in;
        if (e.type !== "playOver" || runner === null) continue;
        const run = e.ruling.runs.find((r) => r.id === runner);
        if (!run) continue;
        scored++;
        expect(run.earned).toBe(false);
        runner = null;
      }
    }
    expect(scored).toBeGreaterThan(0);
  });
});
