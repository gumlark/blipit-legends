import type { GameEvent, Running } from "@blipit/engine";

type Placement = "scored" | "out" | "left" | "none";

/** Played halves only. Placed runners are in order from the top of the tenth. */
export interface MarginEvidence {
  away: number[];
  home: number[];
  walkOff: boolean;
  placed: Placement[];
}

export function placedOutcome(events: readonly GameEvent[]): Placement | null {
  const start = events[0];
  if (start?.type !== "halfStart") return null;
  let runner = start.runnerOnSecond;
  let outcome: Placement = runner === null ? "none" : "left";
  let sawPlay = false;
  let next = start.n;
  for (const event of events) {
    if (event.n !== next++) return null;
    if (event.type === "halfEnd") {
      if (!sawPlay || event.inning !== start.inning || event.batting !== start.batting) return null;
      // As in the book, a runner with neither a credited run nor an out is left.
      // They need not still occupy a base when a third out cancels a run.
      return outcome;
    }
    if (event.type === "changed" && event.as === "run" && event.out === runner) {
      runner = event.in;
    }
    if (event.type !== "playOver") continue;
    sawPlay = true;
    if (outcome !== "left") continue;
    if (event.ruling.runs.some((run) => run.id === runner)) outcome = "scored";
    else if (event.ruling.outs.some((out) => out.id === runner)) outcome = "out";
  }
  return null;
}

interface Final {
  away: number;
  home: number;
  inning: number;
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const total = (line: number[]) => line.reduce((sum, runs) => sum + runs, 0);

/** Missing evidence is unknown. A complete line that disagrees with the recorded game is an error. */
function complete(final: Final, data?: MarginEvidence): data is MarginEvidence {
  if (!data) return false;
  const { away, home, walkOff, placed } = data;
  const n = final.inning;
  const skipped = n === 9 && final.home > final.away && !walkOff;
  const homeHalves = n - Number(skipped);
  if (
    !Array.isArray(away) ||
    !Array.isArray(home) ||
    !Array.isArray(placed) ||
    typeof walkOff !== "boolean" ||
    away.length < n ||
    home.length < homeHalves ||
    placed.length < 2 * (n - 9)
  )
    return false;
  if (
    away.length !== n ||
    home.length !== homeHalves ||
    placed.length !== 2 * (n - 9) ||
    !away.every(count) ||
    !home.every(count) ||
    total(away) !== final.away ||
    total(home) !== final.home ||
    walkOff !== (final.home > final.away && !skipped)
  )
    throw Error("Inconsistent final line score");

  let margin = total(home.slice(0, 8)) - total(away.slice(0, 8));
  for (let i = 8; i < n; i++) {
    margin -= away[i]!;
    if ((margin > 0) !== skipped) throw Error("Inconsistent skipped home half");
    if (!skipped) margin += home[i]!;
    if (i + 1 < n && margin !== 0) throw Error("Game continued without a tie");
  }
  for (const [i, outcome] of placed.entries()) {
    const runs = (i % 2 ? home : away)[9 + Math.floor(i / 2)];
    if (!["scored", "out", "left", "none"].includes(outcome) || (outcome === "scored" && !runs))
      throw Error("Inconsistent placed runner");
  }
  return true;
}

export function captureMargins({ book, closed }: Running): MarginEvidence {
  const [away, home] = book.teams;
  const data: MarginEvidence = {
    away: away.line,
    home: home.line,
    walkOff: book.walkOff,
    placed: [],
  };
  for (const half of closed) {
    if (half.inning <= 9) continue;
    const outcome = placedOutcome(half.events);
    if (outcome === null || data.placed.length !== 2 * (half.inning - 10) + half.batting)
      throw Error("Missing extra half");
    data.placed.push(outcome);
  }
  const final = { away: away.runs, home: home.runs, inning: book.innings };
  if (!book.over || book.innings < 9 || !complete(final, data))
    throw Error("Incomplete game for margin study");
  return data;
}

type Histogram = Record<string, number>;
const histogram = (): Histogram => ({});
const mark = (table: Histogram, key: number | string) => {
  table[key] = (table[key] ?? 0) + 1;
};

const observations = () => ({
  through8: histogram(),
  top9: histogram(),
  through9: histogram(),
  walkOffs: 0,
  placed: { away: histogram(), home: histogram() },
  innings: {} as Record<number, { halves: number; threePlus: number }>,
});
const bucket = () => ({
  games: 0,
  unknown: 0,
  observed: null as ReturnType<typeof observations> | null,
});
const finishes = () => ({ oneRun: bucket(), twoToFour: bucket(), fivePlus: bucket() });

/** One schedule and pickoff setting. A positive margin means the home team leads. */
export function marginReport(rows: (Final & { evidence?: MarginEvidence })[]) {
  const result = { regulation: finishes(), extras: finishes() };
  for (const row of rows) {
    const margin = Math.abs(row.home - row.away);
    if (!count(row.inning) || row.inning < 9 || !count(row.away) || !count(row.home) || !margin)
      throw Error("Invalid final game");
    const group = row.inning > 9 ? result.extras : result.regulation;
    const cell = margin === 1 ? group.oneRun : margin >= 5 ? group.fivePlus : group.twoToFour;
    cell.games++;
    if (!complete(row, row.evidence)) {
      cell.unknown++;
      continue;
    }
    const { away, home, walkOff, placed } = row.evidence;
    const stats = (cell.observed ??= observations());
    const through8 = total(home.slice(0, 8)) - total(away.slice(0, 8));
    const top9 = through8 - away[8]!;
    mark(stats.through8, through8);
    mark(stats.top9, top9);
    mark(stats.through9, home.length === 8 ? "skipped" : top9 + home[8]!);
    stats.walkOffs += Number(walkOff);
    placed.forEach((outcome, i) => mark(i % 2 ? stats.placed.home : stats.placed.away, outcome));
    for (const line of [away, home]) {
      line.forEach((runs, i) => {
        const inning = (stats.innings[i + 1] ??= { halves: 0, threePlus: 0 });
        inning.halves++;
        if (runs >= 3) inning.threePlus++;
      });
    }
  }
  return result;
}
