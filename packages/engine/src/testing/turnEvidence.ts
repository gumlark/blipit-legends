import type { GameEvent, OutMade } from "../contract";
import { TICKS } from "../physics";
import type { Counts } from "./gameGroups";

// MLB 2026 rule 9.11. The engine emits a misplayed fact even for a
// difficult chance. Only a charged error localized between outs is
// conclusive here. The credited thrower may differ from the receiver.
export function twoOutEvidence(
  steps: readonly GameEvent[],
  outs: readonly OutMade[],
  errors: readonly string[],
): Counts {
  const marks = steps.filter((s) => s.type === "out");
  const uncertain = { n: 1, incomplete: 1 };
  if (
    outs.length !== 2 ||
    marks.length !== 2 ||
    marks.some(({ out }, i) => {
      const expected = outs[i]!;
      return (
        out.id !== expected.id ||
        out.tick !== expected.tick ||
        out.at !== expected.at ||
        out.how !== expected.how
      );
    }) ||
    outs[0]!.id === outs[1]!.id ||
    outs[0]!.tick > outs[1]!.tick ||
    marks[0]!.pitchNo !== marks[1]!.pitchNo
  )
    return uncertain;

  // The stream breaks ties when both events have the same simulation tick.
  const start = steps.indexOf(marks[0]!);
  const end = steps.indexOf(marks[1]!);
  const mistakes = steps.filter((s) => s.type === "misplayed");
  if (errors.length > mistakes.length) return uncertain;
  const between = steps.slice(start + 1, end).filter((s) => s.type === "misplayed");
  if (!between.length) return { n: 1, supported: 1 };
  if (errors.length > mistakes.length - between.length) return { n: 1, interveningError: 1 };
  return { n: 1, ambiguousMisplay: 1 };
}

/** Keep the historical two-out sample separate from evidence for MLB Rule 9.11.
 * Older chunks can lack evidence for some or all plays. Neither an uncharged
 * misplay nor a missing observation establishes scorer credit. */
export function doublePlayBounds(raw: number, teamGames: number, evidence?: Counts) {
  const {
    n = 0,
    supported = 0,
    interveningError = 0,
    ambiguousMisplay = 0,
    incomplete = 0,
  } = evidence ?? {};
  if (
    [raw, teamGames, n, supported, interveningError, ambiguousMisplay, incomplete].some(
      (v) => !Number.isSafeInteger(v) || v < 0,
    ) ||
    n !== supported + interveningError + ambiguousMisplay + incomplete ||
    n > raw
  )
    throw new Error("Inconsistent double-play evidence");
  const unmeasured = raw - n;
  const unresolved = ambiguousMisplay + incomplete + unmeasured;
  return {
    raw,
    supported,
    interveningError,
    ambiguousMisplay,
    incomplete,
    unmeasured,
    unresolved,
    teamGames,
    lowerPerTeamGame: teamGames ? supported / teamGames : null,
    upperPerTeamGame: teamGames ? (supported + unresolved) / teamGames : null,
  };
}

/** Keep just the ordered events that can change double-play credit. */
export class DoublePlayEvidence {
  private readonly steps: GameEvent[] = [];
  private readonly counts: Counts = {};

  observe(event: GameEvent) {
    if (event.type === "halfStart" || event.type === "pitch") this.steps.length = 0;
    if (event.type === "out" || event.type === "misplayed") this.steps.push(event);
    if (event.type !== "playOver") return;
    const row =
      event.ruling.outs.length === 2
        ? twoOutEvidence(this.steps, event.ruling.outs, event.errors)
        : undefined;
    this.steps.length = 0;
    if (row) this.add(row);
    return row;
  }

  add(row: Counts) {
    for (const [key, value] of Object.entries(row))
      this.counts[key] = (this.counts[key] ?? 0) + value;
  }

  summary(raw: number, teamGames: number) {
    return doublePlayBounds(raw, teamGames, this.counts);
  }
}

// Subset of the historical force-at-second opportunities. Follow the
// actual putout fielder's next release, not a later throw in a rundown.
export function pivotEvidence(
  steps: readonly GameEvent[],
  first: OutMade,
  batter: string,
  second?: OutMade,
): Counts {
  const base = { n: 1 };
  const index = steps.findIndex(
    (s) => s.type === "out" && s.out.id === first.id && s.out.tick === first.tick,
  );
  const holder = first.credit.at(-1);
  if (index < 0 || !holder) return { ...base, incomplete: 1 };
  const next = steps
    .slice(index + 1)
    .find(
      (s) =>
        s.type === "threw" ||
        s.type === "fielded" ||
        s.type === "misplayed" ||
        s.type === "out" ||
        (s.type === "touched" && s.runner === batter && s.bag === 1),
    );
  if (next?.type === "misplayed" || next?.type === "fielded") return { ...base, uncertain: 1 };
  if (next?.type !== "threw") return { ...base, noRelease: 1 };
  if (next.by !== holder || next.tick < first.tick) return { ...base, incomplete: 1 };
  if (next.to !== 1) return { ...base, elsewhere: 1 };
  const before = steps
    .slice(0, index)
    .reverse()
    .find((s) => s.type === "fielded" || s.type === "threw" || s.type === "misplayed");
  const row: Counts = {
    ...base,
    attempts: 1,
    forceTicks: next.tick - first.tick,
    batterOutAtFirst: +(second?.id === batter && second.at === 1 && second.tick >= next.tick),
  };
  if (before?.type === "fielded" && before.by === holder && before.tick <= first.tick) {
    const prior = steps
      .slice(0, steps.indexOf(before))
      .reverse()
      .find((s) => s.type === "threw" || s.type === "fielded" || s.type === "misplayed");
    row.timed = 1;
    row.fromThrow = +(prior?.type === "threw");
    row.possessionTicks = next.tick - before.tick;
    row.shortPossession = +(row.possessionTicks < TICKS * 0.4);
    row.shortAfterForce = +(row.forceTicks! < TICKS * 0.4);
  }
  return row;
}
