import type { BatPhysics, GameEvent, Pickoff, Setup } from "@blipit/engine";
import { playGame, problemsIn } from "@blipit/engine/testing";

export function sampleRange(count: string, start = "0") {
  const pairs = Number(count);
  const first = Number(start);
  if (
    !Number.isSafeInteger(pairs) ||
    pairs < 1 ||
    pairs > 40 ||
    !Number.isSafeInteger(first) ||
    first < 0 ||
    !start.trim() ||
    first + pairs > 56000 ||
    (first < 28000 && first + pairs > 28000)
  )
    throw new Error("Use 1–40 pairs within a single 28,000-game schedule");
  return { first, pairs };
}

/** Count decisions on the complete event stream. A return can cause a second decision on the same pitch number. */
export function observeMoves(events: readonly GameEvent[]) {
  const counts = {
    pitches: 0,
    opportunities: 0,
    runnersPresent: 0,
    throwsWithoutPitch: 0,
    returns: 0,
    tags: 0,
    misses: 0,
    pickoffErrors: 0,
    advances: 0,
    extraBases: 0,
    excessDisengagements: 0,
    awardedBases: 0,
    steals: 0,
    caughtStealing: 0,
    errors: 0,
    runs: 0,
  };
  let bases: (string | null)[] = [];
  let throwing: Pickoff | undefined;
  let balls = 0,
    strikes = 0;
  let pitched = false;
  for (const e of events) {
    if (e.type === "halfStart") {
      bases = [null, e.runnerOnSecond, null];
      balls = strikes = 0;
    }
    if (e.type === "changed" && e.as === "run")
      bases = bases.map((id) => (id === e.out ? e.in : id));
    if (e.type === "pitch" || e.type === "pickoff") {
      if (pitched || throwing) throw new Error("Two deliveries in one play");
      const occupied = bases.filter(Boolean).length;
      if (occupied) {
        counts.opportunities++;
        counts.runnersPresent += occupied;
      }
      if (e.type === "pitch") {
        pitched = true;
        counts.pitches++;
      } else {
        if (bases[e.pickoff.base - 1] !== e.pickoff.runner)
          throw new Error("Pickoff target absent");
        throwing = e.pickoff;
      }
      if (e.pitchNo !== counts.pitches) throw new Error("Pitch number drift");
    }
    if (e.type !== "playOver") continue;
    const { pickoff, ruling, errors, steal } = e;
    if (
      throwing?.runner !== pickoff?.runner ||
      throwing?.base !== pickoff?.base ||
      throwing?.result !== pickoff?.result ||
      e.pitchNo !== counts.pitches
    )
      throw new Error("Unmatched throw or pitch count");
    counts.errors += errors.length;
    counts.runs += ruling.runs.length;
    if (steal) counts[steal.safe ? "steals" : "caughtStealing"]++;
    if (pickoff) {
      if (balls !== e.after.balls || strikes !== e.after.strikes)
        throw new Error("Count changed on a throw");
      if (pitched || ruling.batter !== null || steal)
        throw new Error("Pickoff also recorded as a pitch, PA or steal");
      counts.throwsWithoutPitch++;
      counts.pickoffErrors += errors.length;
      if (pickoff.miss) counts.misses++;
      // Count every runner moving, including the run from third. Do not count a retired runner.
      const gained = bases.reduce((sum, id, i) => {
        if (!id) return sum;
        const to = ruling.runs.some((r) => r.id === id)
          ? 3
          : ruling.bases.findIndex((b) => b?.id === id);
        return sum + Math.max(0, to - i);
      }, 0);
      const tag = ruling.outs.some((out) => out.how === "tag" && out.id === pickoff.runner);
      if (tag !== (pickoff.result === "out")) throw new Error("Unmatched pickoff tag");
      switch (pickoff.result) {
        case "out":
          counts.tags++;
          break;
        case "return":
          counts.returns++;
          break;
        case "advance":
          if (!gained) throw new Error("Advance without a base");
          counts.advances++;
          counts.extraBases += gained;
          break;
        case "excessDisengagement":
          if (gained !== bases.filter(Boolean).length) throw new Error("Incomplete base award");
          counts.excessDisengagements++;
          counts.awardedBases += gained;
          break;
      }
    }
    bases = ruling.bases.map((r) => r?.id ?? null);
    balls = e.after.balls;
    strikes = e.after.strikes;
    pitched = false;
    throwing = undefined;
  }
  if (throwing || pitched) throw new Error("Unfinished play");
  return counts;
}

export function measureGame(setup: Setup, physics?: BatPhysics) {
  return measureResult(setup, playGame(setup, { physics }));
}

export function measureResult(setup: Setup, result: ReturnType<typeof playGame>) {
  const { game, book, closed } = result;
  const issues = problemsIn(game, book);
  if (issues.length) throw new Error("Seed " + setup.seed + ": " + issues.join(", "));
  const counts = observeMoves(closed.flatMap((half) => half.events));
  const lines = book.teams.flatMap((team) => Object.values(team.batters));
  const arms = book.teams.flatMap((team) => Object.values(team.pitchers));
  const [away, home] = game.now.score;
  const margin = Math.abs(away - home);
  if (
    counts.pitches !== game.now.pitchNo ||
    counts.pitches !== arms.reduce((n, p) => n + p.pitches, 0) ||
    counts.runs !== away + home ||
    counts.errors !== book.teams[0].errors + book.teams[1].errors ||
    counts.steals !== lines.reduce((n, b) => n + b.sb, 0) ||
    counts.caughtStealing !== lines.reduce((n, b) => n + b.cs, 0) ||
    counts.throwsWithoutPitch !==
      counts.returns + counts.tags + counts.advances + counts.excessDisengagements ||
    (!setup.rules.pickoffs && counts.throwsWithoutPitch)
  )
    throw new Error("Pickoff reconciliation failed at seed " + setup.seed);
  return {
    ...counts,
    away,
    home,
    margin,
    oneRunGames: Number(margin === 1),
    winsByFive: Number(margin >= 5),
  };
}

type Line = ReturnType<typeof measureGame>;

export function summarize(lines: Line[]) {
  if (!lines.length) throw new Error("No complete games");
  const totals = { ...lines[0]! };
  for (const line of lines.slice(1))
    for (const key of Object.keys(totals) as (keyof Line)[]) totals[key] += line[key];
  const games = lines.length;
  const teamGames = 2 * games;
  return {
    games,
    teamGames,
    totals,
    runsPerTeamGame: totals.runs / teamGames,
    stealsPerTeamGame: totals.steals / teamGames,
    throwsPerOpportunity: totals.opportunities
      ? totals.throwsWithoutPitch / totals.opportunities
      : null,
    tagsPerThrow: totals.throwsWithoutPitch ? totals.tags / totals.throwsWithoutPitch : null,
    meanMargin: totals.margin / games,
    oneRunShare: totals.oneRunGames / games,
    fivePlusShare: totals.winsByFive / games,
  };
}

export function playPair(setup: Setup, physics?: BatPhysics) {
  // Clone each arm before either game so lineup changes cannot cross over.
  const off = structuredClone(setup);
  const on = structuredClone(setup);
  off.rules.pickoffs = false;
  on.rules.pickoffs = true;
  const without = measureGame(off, physics);
  const withPickoffs = measureGame(on, physics);
  return {
    seed: setup.seed,
    without,
    withPickoffs,
    runDelta: withPickoffs.runs - without.runs,
    marginDelta: withPickoffs.margin - without.margin,
  };
}
