import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it, vi } from "vitest";

import { Director, REPLAY_COMES_IN } from "../director/Director";
import { type ReplayOptions, replaysFor } from "../director/replays";
import { buildPlayScript } from "../timeline/buildScript";
import type { Highlight } from "./bestPlays";
import { playOfTheGame, rememberPlays } from "./bestPlays";
import { buildPlayOfTheGame } from "./buildReel";
import { FIRST, SECOND, story, THIRD } from "./story.testHelper";

const LIKE_TV = { pacing: "realistic", enabled: true, deciding: false } as const;
const bestOf = (events: PlayEvent[]) => ({ plays: rememberPlays([], events), partial: false });
const lastOf = (events: PlayEvent[]) => events[events.length - 1] as Highlight;
const pick = (events: PlayEvent[]) => playOfTheGame(bestOf(events), lastOf(events));

/** The home side is ahead 1-2 after a homer late in the game, and holds on. */
const game = story(
  { inning: 2, atBat: 0, score: [0, 0], result: "single", on: THIRD },
  { inning: 3, atBat: 1, score: [1, 0], result: "single", on: THIRD },
  { inning: 7, atBat: 1, score: [1, 1], result: "homerun" },
  { inning: 8, atBat: 0, score: [1, 2], result: "single" },
  { inning: 8, atBat: 0, score: [1, 2], outcome: "called_strike" },
  { inning: 9, atBat: 0, score: [1, 2], result: "strikeout", already: 2 },
);
const HOMER = game[2];

describe("the play of the game", () => {
  it("is a play by the winners: runs or a base for them, or an out against the others", () => {
    // The losers had a slam and a triple, all of it for nothing.
    const slam = { result: "homerun", on: [true, true, true] } as const;
    const lost = story(
      { inning: 1, atBat: 0, score: [0, 0], ...slam },
      { inning: 6, atBat: 1, score: [4, 4], result: "single", on: THIRD },
      { inning: 8, atBat: 0, score: [4, 5], result: "triple" },
      { inning: 9, atBat: 0, score: [4, 5], result: "fly_out", already: 2 },
    );
    expect(pick(lost)).toBe(lost[1]);
  });

  it("is the hit that decided a game, not a homer in a lead that was lost", () => {
    const ninth = story(
      { inning: 1, atBat: 0, score: [0, 0], result: "homerun" },
      { inning: 1, atBat: 1, score: [1, 0], result: "homerun" },
      { inning: 3, atBat: 0, score: [1, 1], result: "triple", on: THIRD },
      { inning: 6, atBat: 1, score: [2, 2], result: "single", on: THIRD },
      { inning: 7, atBat: 0, score: [2, 3], result: "single", on: THIRD },
      { inning: 9, atBat: 0, score: [3, 3], result: "single", on: THIRD },
      { inning: 9, atBat: 1, score: [4, 3], result: "pop_out", already: 2 },
    );
    expect(pick(ninth)).toBe(ninth[5]);
    const seventh = story(
      { inning: 2, atBat: 1, score: [0, 0], result: "homerun" },
      { inning: 4, atBat: 1, score: [0, 1], result: "homerun" },
      { inning: 6, atBat: 0, score: [0, 2], result: "homerun", on: SECOND },
      { inning: 7, atBat: 1, score: [2, 2], result: "single", on: THIRD },
      { inning: 9, atBat: 0, score: [2, 3], result: "ground_out", already: 2 },
    );
    expect(pick(seventh)).toBe(seventh[3]);
  });

  it("is no homer that only made a safe lead bigger", () => {
    const easy = story(
      { inning: 4, atBat: 0, score: [3, 0], result: "double", on: [false, true, true] },
      { inning: 8, atBat: 0, score: [5, 0], result: "homerun" },
      { inning: 9, atBat: 1, score: [6, 0], result: "strikeout", already: 2 },
    );
    expect(pick(easy)).toBe(easy[0]);
  });

  it("is no error, walk or run-scoring out while there is anything better", () => {
    const [error, walk, grounder, turned, last] = story(
      { inning: 5, atBat: 1, score: [0, 0], result: "reached_on_error", on: THIRD },
      { inning: 5, atBat: 1, score: [0, 1], result: "walk", on: [true, true, true] },
      { inning: 5, atBat: 1, score: [0, 2], result: "ground_out", on: THIRD, runs: 1 },
      { inning: 6, atBat: 0, score: [0, 3], result: "double_play", on: FIRST },
      { inning: 9, atBat: 0, score: [0, 3], result: "strikeout", already: 2 },
    );
    expect(pick([error, walk, grounder, turned, last])).toBe(turned);
    expect(pick([error, walk, grounder, last])).toBe(error);
  });

  it("is never a run by the losers, even on an out", () => {
    const [fly, last] = story(
      { inning: 7, atBat: 0, score: [0, 1], result: "sacrifice_fly", on: THIRD },
      { inning: 9, atBat: 0, score: [1, 2], result: "strikeout", already: 2 },
    );
    expect(fly).toMatchObject({ runs: 1, outs: 1 });
    expect(pick([fly, last])).toBeNull();
  });

  it("is there too when a pitch in the middle of a turn at bat ends the game", () => {
    const [homer, wild] = story(
      { inning: 7, atBat: 1, score: [1, 0], result: "homerun" },
      { inning: 9, atBat: 1, score: [1, 1], outcome: "ball", on: THIRD, runs: 1 },
    );
    expect(wild).toMatchObject({ endsGame: true, result: null });
    expect(pick([homer, wild])).toBe(homer);
  });

  it("is never just the last out, but may be a hit that wins the game on the spot", () => {
    expect(pick(game)).toBe(HOMER);
    // With a runner thrown out on it, too.
    const winning = story(
      { inning: 7, atBat: 1, score: [1, 0], result: "homerun" },
      { inning: 9, atBat: 1, score: [1, 1], result: "single", on: THIRD, runs: 1, outs: 1 },
    );
    expect(pick(winning)).toBe(winning[1]);
  });

  it("is not named before the game is over, or when part of the game was not seen", () => {
    expect(pick(game.slice(0, -1))).toBeNull();
    expect(playOfTheGame({ ...bestOf(game), partial: true }, lastOf(game))).toBeNull();
    expect(playOfTheGame({ plays: [], partial: false }, lastOf(game))).toBeNull();
    expect(buildPlayOfTheGame({ plays: [], partial: false }, lastOf(game))).toEqual([]);
  });

  it("is one clip of the whole play, under half a minute", () => {
    const [clip, ...others] = buildPlayOfTheGame(bestOf(game), lastOf(game));
    expect(others).toEqual([]);
    expect(clip.playOfTheGame).toBe(true);
    expect(clip.script.event).toBe(HOMER);
    expect(clip.from).toBeLessThan(clip.script.thrownAt ?? clip.script.revealAt);
    expect(clip.to).toBeGreaterThan(clip.script.revealAt);
    expect(clip.to - clip.from).toBeLessThan(30);
  });
});

describe("after the final out", () => {
  const last = lastOf(game);
  const clips = buildPlayOfTheGame(bestOf(game), last);
  const end = () => {
    const director = new Director(
      "realistic",
      {
        onOver: (script) => replaysFor(script, LIKE_TV, () => clips),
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
      revealedSeq: last.seq,
    });
    director.advance(REPLAY_COMES_IN + 0.01);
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
      sawPitch ||= thrown === HOMER;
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

  it("takes its sounds along when it goes", () => {
    const onFlush = vi.fn();
    const onCue = vi.fn();
    const director = new Director("realistic", { onFlush, onCue });
    const play = (seconds: number) => {
      director.playClips(clips, "auto");
      for (let t = 0; t < seconds && director.snapshot().clip; t += 0.05) director.advance(0.05);
    };
    play(60);
    expect(onCue.mock.calls.some(([cue]) => cue.kind === "sound")).toBe(true);
    expect(onFlush).toHaveBeenCalledTimes(1);
    play(4);
    director.dropAutoReplay();
    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  it("stays away with replays turned off, and at a pace that has no time for them", () => {
    const script = buildPlayScript(last, { stage: null, pacing: "realistic" });
    const after = (options: Partial<ReplayOptions>) =>
      replaysFor(script, { ...LIKE_TV, ...options }, () => clips);
    expect(after({})).toBe(clips);
    expect(after({ enabled: false })).toBeNull();
    expect(after({ pacing: "fast" })).toBeNull();
  });

  it("asks for it after the last play only", () => {
    const biggest = vi.fn(() => []);
    for (const event of game.slice(2, 5))
      replaysFor(buildPlayScript(event, { stage: null, pacing: "realistic" }), LIKE_TV, biggest);
    expect(biggest).not.toHaveBeenCalled();
  });
});
