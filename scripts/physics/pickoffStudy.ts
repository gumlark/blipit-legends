import { type BalanceChunk, mergeBalance, outOfRange } from "@blipit/engine/testing";

import { type measureResult, observeMoves, summarize } from "./pickoffPairs";
import { type MarginEvidence, marginReport } from "./regulationMargins";

export type StudyLine = ReturnType<typeof measureResult> & {
  inning: number;
  doublePlays: number;
  triples: number;
  left: number;
  pa: number;
  singles: number;
};
type Arm = "without" | "withPickoffs";
type Meta = Pick<BalanceChunk, "revision" | "engine" | "first" | "count" | "offset">;
export type Block = Meta &
  Record<Arm, Omit<BalanceChunk, keyof Meta>> & {
    rows: ({
      seed: number;
      margins?: Partial<Record<Arm, MarginEvidence>>;
    } & Record<Arm, StudyLine>)[];
  };

const moveKeys = Object.keys(observeMoves([])) as (keyof ReturnType<typeof observeMoves>)[];

function reconcile(block: Block, arm: Arm) {
  const { totals, games, turns } = block[arm];
  const rows = block.rows.map((pair) => pair[arm]);
  const { totals: sums } = summarize(rows);
  const { line, counts, more } = totals;
  const sum = (key: keyof StudyLine) => rows.reduce((s, row) => s + row[key], 0);
  if (
    rows.some(
      (r, i) =>
        moveKeys.some((k) => !Number.isSafeInteger(r[k])) ||
        !Number.isSafeInteger(r.inning) ||
        r.away !== totals.runs[2 * i] ||
        r.home !== totals.runs[2 * i + 1] ||
        r.away + r.home !== r.runs ||
        r.margin !== Math.abs(r.away - r.home) ||
        r.oneRunGames !== Number(r.margin === 1) ||
        r.winsByFive !== Number(r.margin >= 5) ||
        r.throwsWithoutPitch > r.opportunities ||
        r.opportunities > r.throwsWithoutPitch + r.pitches ||
        r.runnersPresent > 3 * r.opportunities ||
        r.misses > r.throwsWithoutPitch ||
        r.pickoffErrors > r.errors ||
        r.extraBases < r.advances ||
        r.awardedBases < r.excessDisengagements ||
        r.opportunities > r.runnersPresent ||
        r.throwsWithoutPitch !== r.tags + r.returns + r.advances + r.excessDisengagements ||
        Object.values(r).some((x) => !Number.isSafeInteger(x) || x < 0),
    ) ||
    (arm === "without" && sums.throwsWithoutPitch !== 0) ||
    sums.pitches !== totals.sums.pitches ||
    sums.steals !== more.sb ||
    sums.caughtStealing !== more.cs ||
    sums.errors !== counts.errors ||
    sums.runs !== games.all?.runs ||
    sums.oneRunGames !== games.all?.one ||
    sums.winsByFive !== games.all?.five ||
    sum("pa") !== line.pa ||
    sum("triples") !== line.triples ||
    sum("singles") !== line.h - line.hr - line.triples - line.doubles ||
    sum("left") !== counts.left ||
    sum("doublePlays") !== counts.doublePlays ||
    counts.doublePlays !== (turns.twoOutEvidence?.n ?? 0) ||
    (turns.force?.pivot ?? 0) !== (turns.pivotEvidence?.n ?? 0) ||
    rows.filter((r) => r.inning > 9).length !== counts.extra
  )
    throw Error("Inconsistent " + arm + " block at " + (block.first + block.offset));
}

/** Pool counts within each arm only after checking every score and seed. */
export function study(blocks: Block[], expected = 1000) {
  if (blocks.length !== (2 * expected) / 40) throw Error("Unexpected number of blocks");
  for (const b of blocks) {
    if (
      b.revision !== blocks[0]!.revision ||
      b.engine !== blocks[0]!.engine ||
      ![0, 28000].includes(b.offset) ||
      b.count !== 40 ||
      b.rows.length !== b.count ||
      b.rows.some((p, i) => p.seed !== 1 + b.offset + b.first + i)
    )
      throw Error("Mismatched fixture or revision");
    reconcile(b, "without");
    reconcile(b, "withPickoffs");
  }
  function group(offset: number) {
    const all = blocks.filter((b) => b.offset === offset).sort((a, b) => a.first - b.first);
    const rows = all.flatMap((b) => b.rows);
    function report(arm: Arm) {
      const chunks = all.map(({ revision, engine, first, count, offset, ...data }) => ({
        revision,
        engine,
        first,
        count,
        offset,
        ...data[arm],
      }));
      const { games, turns, advances, touched, tally, pitching } = mergeBalance(
        chunks,
        offset,
        expected,
      );
      const season = tally.sum();
      if (Object.values(season).some((m) => !Number.isFinite(m.value) || !Number.isFinite(m.luck)))
        throw Error("Missing rate");
      const { line, more, counts } = tally.totals();
      return {
        pickoffs: summarize(rows.map((r) => r[arm])),
        ...(process.env.RULE_911 === "1" && { rule911: tally.rule911() }),
        ...(process.env.REGULATION_MARGINS === "1" && {
          margins: marginReport(rows.map((r) => ({ ...r[arm], evidence: r.margins?.[arm] }))),
        }),
        season,
        outside: outOfRange(season, 0),
        strict: outOfRange(season, 1),
        line,
        more,
        counts,
        games,
        turns,
        advances,
        touched,
        pitching,
      };
    }
    const changed = rows.filter(
      ({ without: a, withPickoffs: b }) => a.away !== b.away || a.home !== b.home,
    );
    const onlyReturns = ({ withPickoffs: b }: Block["rows"][number]) =>
      b.throwsWithoutPitch > 0 && b.returns === b.throwsWithoutPitch;
    const result = {
      scoresChanged: changed.length,
      winnersChanged: changed.filter(
        ({ without: a, withPickoffs: b }) => a.home > a.away !== b.home > b.away,
      ).length,
      gamesWithThrow: rows.filter((r) => r.withPickoffs.throwsWithoutPitch > 0).length,
      gamesWithTag: rows.filter((r) => r.withPickoffs.tags > 0).length,
      gamesWithOnlyReturns: rows.filter(onlyReturns).length,
      scoreChangesOnReturnsOnly: changed.filter(onlyReturns).length,
      scoreChangesWithoutThrows: changed.filter((r) => !r.withPickoffs.throwsWithoutPitch).length,
      moreRuns: changed.filter((r) => r.withPickoffs.runs > r.without.runs).length,
      fewerRuns: changed.filter((r) => r.withPickoffs.runs < r.without.runs).length,
    };
    return { without: report("without"), withPickoffs: report("withPickoffs"), result };
  }
  return {
    revision: blocks[0]!.revision,
    engine: blocks[0]!.engine,
    matched: group(0),
    holdout: group(28000),
  };
}
