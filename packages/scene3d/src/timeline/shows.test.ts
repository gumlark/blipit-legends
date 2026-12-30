import { expect, it } from "vitest";

import { showBefore, type ShowKind } from "./shows";

const games = Array.from({ length: 300 }, (_, i) => `game-${i}`);
/** The shows of a game, by the number of halves played before each. */
const night = (game: string): { at: number; show: ShowKind }[] =>
  Array.from({ length: 24 }, (_, at) => at).flatMap((at) => {
    const show = showBefore(game, Math.floor(at / 2) + 1, (at % 2) as 0 | 1);
    return show ? [{ at, show }] : [];
  });

it("has one race, one guessing game and a few things for the crowd to do", () => {
  for (const game of games) {
    const shows = night(game).map(({ show }) => show);
    const count = (kind: ShowKind) => shows.filter((show) => show === kind).length;
    expect(shows).toHaveLength(7);
    expect([count("derby"), count("caps")]).toEqual([1, 1]);
    expect([2, 3]).toContain(count("clap"));
    expect(count("clap") + count("meter")).toBe(5);
  }
});

it("leaves the stretch and some other breaks to the organist", () => {
  for (const game of games) {
    const taken = night(game).map(({ at }) => at);
    expect(taken).not.toContain(13);
    expect(taken.every((at) => at >= 3 && at <= 16)).toBe(true);
    expect([3, 4, 5, 6, 7, 8, 9, 10, 11].filter((at) => !taken.includes(at))).toHaveLength(3);
  }
});

it("never has the crowd do the same thing twice running", () => {
  for (const game of games) {
    const asked = night(game).filter(({ show }) => show === "clap" || show === "meter");
    asked.slice(1).forEach(({ show }, i) => expect(show).not.toBe(asked[i]!.show));
  }
});

it("is another evening in another game", () => {
  const nights = new Set(games.map((game) => JSON.stringify(night(game))));
  expect(nights.size).toBeGreaterThan(200);
});
