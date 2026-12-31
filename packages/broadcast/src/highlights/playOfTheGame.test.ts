import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import type { Highlight } from "./bestPlays";
import { playOfTheGame, rememberPlays } from "./bestPlays";
import { buildPlayOfTheGame } from "./buildReel";
import { game, gameEndingOnAnOut } from "./handPlays.testHelper";

const bestOf = (events: PlayEvent[]) => ({ plays: rememberPlays([], events), partial: false });
const lastOf = (events: PlayEvent[]) => events[events.length - 1] as Highlight;
const pick = (events: PlayEvent[]) => playOfTheGame(bestOf(events), lastOf(events));

describe("the play of the game", () => {
  it("is no homer that only made a safe lead bigger", () => {
    const events = gameEndingOnAnOut();
    const last = lastOf(events);
    const winner = last.after.score[0] > last.after.score[1] ? 0 : 1;
    const at = (lead: number): [number, number] => (winner === 0 ? [lead, 0] : [0, lead]);
    const play = (result: string, inning: number, was: number, runs: number) =>
      ({
        ...pick(events)!,
        ...{ kind: "pitch", result, inning, battingTeam: winner, runs, outs: 0, seq: inning },
        before: { ...last.before, inning, score: at(was) },
        after: { ...last.after, inning, score: at(was + runs) },
      }) as Highlight;
    const double = play("double", 4, 3, 2);
    expect(pick([double, play("homerun", 8, 5, 1), last])).toBe(double);
  });

  it("is never a run by the losers, even on an out", () => {
    const events = gameEndingOnAnOut();
    const { score } = lastOf(events).after;
    const losers = score[0] > score[1] ? 1 : 0;
    const usual = pick(events)!;
    const fly = {
      ...usual,
      ...{ kind: "pitch", result: "sacrifice_fly", battingTeam: losers, outs: 1, runs: 1 },
      seq: usual.seq - 0.5,
    } as Highlight;
    expect(pick([usual, fly, lastOf(events)])).toBe(usual);
    expect(pick([fly, lastOf(events)])).toBeNull();
  });

  it("is there too when a pitch in the middle of a turn at bat ends the game", () => {
    const events = gameEndingOnAnOut();
    const wild = { ...lastOf(events), kind: "pitch", result: null, seq: 9999 } as Highlight;
    expect(pick([...events.slice(0, -1), wild])).toBe(pick(events));
  });

  it("is never just the last out, but may be a hit that wins the game on the spot", () => {
    // One game ends on a winning hit, the other on an out.
    const games = [game(), gameEndingOnAnOut()];
    const endings = games.map((events) => ({
      last: lastOf(events),
      play: pick(events),
    }));
    for (const { last, play } of endings) expect(play === last).toBe(last.runs > 0);
    expect(endings.some(({ last }) => last.runs === 0)).toBe(true);

    // The same game, had its last play brought in a winning run.
    const events = games.find((all) => lastOf(all).runs === 0)!;
    const last = lastOf(events);
    const { battingTeam: team, before } = last;
    const score: [number, number] = [...before.score];
    score[team] = Math.max(...score) + 1;
    // With a runner thrown out on it, too.
    const single = { kind: "pitch", result: "single", runs: 1, outs: 1 };
    const winning = { ...last, ...single, after: { ...last.after, score } } as Highlight;
    expect(pick([...events.slice(0, -1), winning])).toBe(winning);
  });

  it("is not named before the game is over, or when part of the game was not seen", () => {
    const events = gameEndingOnAnOut();
    expect(pick(events.slice(0, -1))).toBeNull();
    expect(playOfTheGame({ ...bestOf(events), partial: true }, lastOf(events))).toBeNull();
    expect(playOfTheGame({ plays: [], partial: false }, lastOf(events))).toBeNull();
    expect(buildPlayOfTheGame({ plays: [], partial: false }, lastOf(events))).toEqual([]);
  });
});
