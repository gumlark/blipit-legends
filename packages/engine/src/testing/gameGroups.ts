import type { Book, Setup, TeamSheet } from "../contract";

export type Counts = Record<string, number>;

export const add = (table: Record<string, Counts>, key: string, values: Counts) => {
  const row = (table[key] ??= {});
  for (const [name, n] of Object.entries(values)) row[name] = (row[name] ?? 0) + n;
};

const strength = (team: TeamSheet) => {
  const arm = team.players[team.startingPitcher]!.ratings;
  const bats =
    team.lineup.reduce((sum, { id }) => {
      const { contact, power } = team.players[id]!.ratings;
      return sum + contact + power;
    }, 0) /
    (2 * team.lineup.length);
  return bats + (arm.control + arm.velocity + arm.movement) / 3;
};

/** Score margins by game context, and pitching totals by role. */
export class GameGroups {
  readonly games: Record<string, Counts> = {};
  readonly pitching: Record<string, Counts> = {};

  protected result(setup: Setup, book: Book, extraBases: number): void {
    let bullpen = 0;
    let starterOuts = 0;
    for (const team of book.teams) {
      for (const [index, id] of team.mound.entries()) {
        const { pitches, bf, r, outs } = team.pitchers[id]!;
        add(this.pitching, index ? "relief" : "starter", { arms: 1, pitches, bf, runs: r, outs });
        if (index) bullpen += pitches;
        else starterOuts += outs;
      }
    }
    const [away, home] = book.teams.map((t) => t.runs) as [number, number];
    const margin = Math.abs(away - home);
    const gap = Math.abs(strength(setup.teams[0]) - strength(setup.teams[1]));
    const summary = { n: 1, runs: away + home, margin, one: +(margin === 1), five: +(margin >= 5) };
    for (const key of [
      "all",
      book.innings > setup.rules.innings ? "extra" : "regulation",
      bullpen >= 100 ? "pen100+" : "penUnder100",
      starterOuts >= 36 ? "SP12+" : "SPunder12",
      gap >= 5 ? "gap5+" : "gapUnder5",
      extraBases >= 2 ? "adv2+" : "advUnder2",
    ])
      add(this.games, key, summary);
  }
}
