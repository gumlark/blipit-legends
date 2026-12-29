import type { Side } from "../contract";
import type { Running } from "../save";

/**
 * What the managers of the 2026 regular season did, for each team in a game unless a share or an
 * average. Counted from Retrosheet's play-by-play, release of December 13, 2026. The information
 * used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org.
 *
 * `low` and `high` are what counts as managing like the majors.
 */
export const MAJORS_MANAGING = {
  pinchHitters: { majors: 0.935, low: 0.7, high: 1.2 },
  /** Of them, those sent up before the seventh. */
  earlyPinchHitters: { majors: 0.202, low: 0.12, high: 0.4 },
  pinchRunners: { majors: 0.197, low: 0.1, high: 0.28 },
  stealsOfSecond: { majors: 0.77, low: 0.6, high: 0.95 },
  stealsOfThird: { majors: 0.099, low: 0.04, high: 0.16 },
  /** Of all steals, those with two out. */
  twoOutSteals: { majors: 0.415, low: 0.33, high: 0.52 },
  relievers: { majors: 3.29, low: 2.9, high: 3.7 },
  starterPitches: { majors: 83.2, low: 79, high: 88 },
  starterOuts: { majors: 15.2, low: 14.5, high: 16.2 },
} as const;

export type Managing = keyof typeof MAJORS_MANAGING;

/** Counts what managers did, by the moment they did it in. */
export class ManagingTally {
  teams = 0;
  /** How often each thing happened, such as "bat, inning 6" for pinch hitters in the sixth. */
  readonly counts: Record<string, number> = {};
  private readonly starters = { pitches: 0, outs: 0 };

  private count(...names: string[]): void {
    for (const name of names) this.counts[name] = (this.counts[name] ?? 0) + 1;
  }

  /** `closed` are the half innings of one whole game, as `playGame` gives them. */
  add({ closed, book, game: { setup } }: Running): void {
    this.teams += 2;
    book.teams.forEach((team, side) => {
      const { pitches, outs } = team.pitchers[setup.teams[side]!.startingPitcher]!;
      this.starters.pitches += pitches;
      this.starters.outs += outs;
    });
    let score: readonly [number, number] = [0, 0];
    let outs = 0;
    const moment = (inning: number, ahead: number) => [
      `inning ${Math.min(inning, 10)}`,
      `lead ${Math.max(-5, Math.min(5, ahead))}`,
      `${outs} out`,
    ];
    for (const { inning, batting, events } of closed) {
      outs = 0;
      for (const e of events) {
        const ahead = (side: Side) => score[side] - score[side === 0 ? 1 : 0];
        if (e.type === "changed")
          this.count(e.as, ...moment(inning, ahead(e.side)).map((when) => `${e.as}, ${when}`));
        if (e.type !== "playOver") continue;
        if (e.steal) {
          const what = `steal of ${e.steal.to === 2 ? "second" : "third"}`;
          this.count(what, ...moment(inning, ahead(batting)).map((when) => `${what}, ${when}`));
          if (e.steal.safe) this.count(`${what}, safe`);
        }
        ({ outs, score } = e.after);
      }
    }
  }

  rates(): Record<Managing, number> {
    const sum = (...names: string[]) =>
      names.reduce((all, name) => all + (this.counts[name] ?? 0), 0);
    const steals = sum("steal of second", "steal of third");
    return {
      pinchHitters: sum("bat") / this.teams,
      earlyPinchHitters: sum(...[1, 2, 3, 4, 5, 6].map((i) => `bat, inning ${i}`)) / this.teams,
      pinchRunners: sum("run") / this.teams,
      stealsOfSecond: sum("steal of second") / this.teams,
      stealsOfThird: sum("steal of third") / this.teams,
      twoOutSteals: sum("steal of second, 2 out", "steal of third, 2 out") / Math.max(1, steals),
      relievers: sum("pitch") / this.teams,
      starterPitches: this.starters.pitches / this.teams,
      starterOuts: this.starters.outs / this.teams,
    };
  }

  /** The rates that are out of range by more than luck explains, in words. */
  outOfRange(): string[] {
    const rates = this.rates();
    return (Object.keys(MAJORS_MANAGING) as Managing[]).flatMap((name) => {
      const { low, high } = MAJORS_MANAGING[name];
      const spread = { starterPitches: 18, starterOuts: 4.5, twoOutSteals: 0.6 };
      const each = name in spread ? spread[name as keyof typeof spread] : Math.sqrt(high * 1.3);
      const luck = (3 * each) / Math.sqrt(this.teams);
      const rate = rates[name];
      return rate < low - luck || rate > high + luck
        ? [`${name} ${rate.toFixed(2)}, not ${low} to ${high}`]
        : [];
    });
  }

  table(): string {
    const rates = this.rates();
    const rows = (Object.keys(MAJORS_MANAGING) as Managing[]).map(
      (name) => `| ${name} | ${MAJORS_MANAGING[name].majors} | ${rates[name].toFixed(3)} |`,
    );
    return [
      "| For each team in a game | Majors 2026 | Here |",
      "| --- | --- | --- |",
      ...rows,
    ].join("\n");
  }
}
