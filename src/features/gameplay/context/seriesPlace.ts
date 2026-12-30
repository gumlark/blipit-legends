/** Where in the playoffs a game is, as far as somebody who talks about it or shows it has to know. */
export interface SeriesPlace {
  /** Players name their leagues, so the round before the final has no name of its own here. */
  round: "semifinal" | "league_final" | "final";
  /** Which game of the series this is, from 1 up. */
  number: number;
  bestOf: 3 | 5 | 7;
  /** Games won before this one, by the visitors and by the home team. */
  wins: readonly [away: number, home: number];
}

/** What this team gets by winning the game: the title, the series, or null for only the game. */
export const clinches = (
  { round, bestOf, wins }: SeriesPlace,
  winner: 0 | 1,
): "title" | "series" | null => {
  if (wins[winner] + 1 !== (bestOf + 1) / 2) return null;
  return round === "final" ? "title" : "series";
};
