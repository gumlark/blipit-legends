import type { PlayEvent } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { Director, REPLAY_COMES_IN } from "../director/Director";
import { replaysFor } from "../director/replays";
import { buildPlayScript } from "../timeline/buildScript";
import type { Highlight } from "./bestPlays";
import { playOfTheGame, rememberPlays } from "./bestPlays";
import { buildPlayOfTheGame } from "./buildReel";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const LIKE_TV = { pacing: "realistic", enabled: true, deciding: false } as const;
const SEEDS = [1, 7, 42, 99, 123, 2024, 31337, 5, 6, 8];
let games: PlayEvent[][];
const bestOf = (events: PlayEvent[]) => ({ plays: rememberPlays([], events), partial: false });
beforeAll(() => {
  games = SEEDS.map((seed) => playGame(seed).events);
});

const lastOf = (events: PlayEvent[]) => events[events.length - 1] as Highlight;

describe("the play of the game", () => {
  it("is a play by the winners: runs or a base for them, or an out against the others", () => {
    for (const events of games) {
      const { score } = lastOf(events).after;
      const winner = score[0] > score[1] ? 0 : 1;
      const play = playOfTheGame(bestOf(events))!;
      if (play.battingTeam === winner) expect(play.runs > 0 || play.outs === 0).toBe(true);
      else expect(play.outs).toBeGreaterThan(0);
    }
  });

  it("is never just the last out, but may be a hit that wins the game on the spot", () => {
    const endings = games.map((events) => ({
      last: lastOf(events),
      play: playOfTheGame(bestOf(events)),
    }));
    for (const { last, play } of endings) expect(play === last).toBe(last.runs > 0);
    expect(endings.some(({ last }) => last.runs === 0)).toBe(true);

    // The same game, had its last play brought in a winning run.
    const events = games.find((all) => lastOf(all).runs === 0)!;
    const last = lastOf(events);
    const { battingTeam: team, before } = last;
    const score: [number, number] = [...before.score];
    score[team] = Math.max(...score) + 1;
    const winning = { ...last, runs: 1, outs: 0, after: { ...last.after, score } } as Highlight;
    expect(playOfTheGame(bestOf([...events.slice(0, -1), winning]))).toBe(winning);
  });

  it("is not named before the game is over, or when part of the game was not seen", () => {
    const [events] = games;
    expect(playOfTheGame(bestOf(events.slice(0, -1)))).toBeNull();
    expect(playOfTheGame({ ...bestOf(events), partial: true })).toBeNull();
    expect(playOfTheGame({ plays: [], partial: false })).toBeNull();
    expect(buildPlayOfTheGame({ plays: [], partial: false })).toEqual([]);
  });

  it("is one clip of the whole play, under half a minute", () => {
    for (const events of games) {
      const [clip, ...others] = buildPlayOfTheGame(bestOf(events));
      expect(others).toEqual([]);
      expect(clip.playOfTheGame).toBe(true);
      expect(clip.from).toBeLessThan(clip.script.thrownAt ?? clip.script.revealAt);
      expect(clip.to).toBeGreaterThan(clip.script.revealAt);
      expect(clip.to - clip.from).toBeLessThan(30);
    }
  });
});

describe("after the final out", () => {
  const events = () => games[2];
  const end = (options: Parameters<typeof replaysFor>[1] = LIKE_TV) => {
    const last = lastOf(events());
    const director = new Director(
      "realistic",
      {
        onOver: (script) => replaysFor(script, options, () => buildPlayOfTheGame(bestOf(events()))),
      },
      last.seq - 1,
    );
    director.enqueue([last]);
    while (director.snapshot().unfolding || !director.snapshot().settled) {
      // Not a word of it while the game is still going on.
      expect(director.snapshot().clip).toBeNull();
      director.advance(0.05);
    }
    return director;
  };

  it("comes once the winners have celebrated, with the score as it stood, and hands back", () => {
    const director = end();
    expect(director.snapshot()).toMatchObject({
      replayComing: true,
      revealedSeq: lastOf(events()).seq,
    });
    director.advance(REPLAY_COMES_IN + 0.01);
    const play = playOfTheGame(bestOf(events()));
    expect(director.snapshot().clip).toMatchObject({
      kind: "auto",
      playOfTheGame: true,
      revealed: false,
      count: 1,
    });
    // How fast the pitch was comes with the pitch.
    expect(director.snapshot().thrown).toBeNull();
    let sawPitch = false;
    let sawResult = false;
    for (let t = 0; t < 40 && director.snapshot().clip; t += 0.05) {
      const { clip, thrown } = director.snapshot();
      sawPitch ||= thrown === play;
      sawResult ||= clip!.revealed;
      director.advance(0.05);
    }
    expect([sawPitch, sawResult]).toEqual([true, true]);
    expect(director.snapshot()).toMatchObject({ clip: null, replayComing: false, settled: true });
    // Once is enough.
    director.advance(5);
    expect(director.snapshot()).toMatchObject({ clip: null, replayComing: false });
  });

  it("is over with one press, before or while it shows", () => {
    for (const wait of [0, REPLAY_COMES_IN + 2]) {
      const director = end();
      if (wait) for (let t = 0; t < wait; t += 0.05) director.advance(0.05);
      expect(director.dropAutoReplay()).toBe(true);
      expect(director.snapshot()).toMatchObject({ clip: null, replayComing: false });
    }
  });

  it("stays away with replays turned off, and at a pace that has no time for them", () => {
    expect(end({ ...LIKE_TV, enabled: false }).snapshot().replayComing).toBe(false);
    expect(end({ ...LIKE_TV, pacing: "fast" }).snapshot().replayComing).toBe(false);
  });

  it("asks for it after the last play only", () => {
    const biggest = vi.fn(() => []);
    for (const event of events().slice(-12, -1))
      replaysFor(buildPlayScript(event, { stage: null, pacing: "realistic" }), LIKE_TV, biggest);
    expect(biggest).not.toHaveBeenCalled();
  });
});
