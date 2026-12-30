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
const pick = (events: PlayEvent[]) => playOfTheGame(bestOf(events), lastOf(events));

describe("the play of the game", () => {
  it("is a play by the winners: runs or a base for them, or an out against the others", () => {
    for (const events of games) {
      const { score } = lastOf(events).after;
      const winner = score[0] > score[1] ? 0 : 1;
      const play = pick(events)!;
      if (play.battingTeam === winner) expect(play.runs > 0 || play.outs === 0).toBe(true);
      else expect([play.outs > 0, play.runs]).toEqual([true, 0]);
    }
  });

  it.each([
    [123, "single", 9],
    [124, "double", 7],
    [130, "single", 7],
  ])(
    "is the hit that decided game %i, not a homer in a lead that was lost",
    (seed, result, inning) => {
      expect(pick(playGame(seed).events)).toMatchObject({ result, inning });
    },
  );

  it("is no homer that only made a safe lead bigger", () => {
    const [events] = games;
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

  it("is no error, walk or run-scoring out while there is anything better", () => {
    for (const seed of [100, ...SEEDS]) {
      const events = seed === 100 ? playGame(seed).events : games[SEEDS.indexOf(seed)];
      const play = pick(events)!;
      if (play.kind === "pitch" && play.runs > 0)
        expect(["homerun", "triple", "double", "single", "sacrifice_fly"]).toContain(play.result);
    }
  });

  it("is never a run by the losers, even on an out", () => {
    const [events] = games;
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
    const [events] = games;
    const wild = { ...lastOf(events), kind: "pitch", result: null, seq: 9999 } as Highlight;
    expect(pick([...events.slice(0, -1), wild])).toBe(pick(events));
  });

  it("is never just the last out, but may be a hit that wins the game on the spot", () => {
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
    const [events] = games;
    expect(pick(events.slice(0, -1))).toBeNull();
    expect(playOfTheGame({ ...bestOf(events), partial: true }, lastOf(events))).toBeNull();
    expect(playOfTheGame({ plays: [], partial: false }, lastOf(events))).toBeNull();
    expect(buildPlayOfTheGame({ plays: [], partial: false }, lastOf(events))).toEqual([]);
  });

  it("is one clip of the whole play, under half a minute", () => {
    for (const events of games) {
      const [clip, ...others] = buildPlayOfTheGame(bestOf(events), lastOf(events));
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
        onOver: (script) =>
          replaysFor(script, options, (last) => buildPlayOfTheGame(bestOf(events()), last)),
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
    const play = pick(events());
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

  it("takes its sounds along when it goes", () => {
    const events = games[2];
    const onFlush = vi.fn();
    const onCue = vi.fn();
    const director = new Director("realistic", { onFlush, onCue });
    const play = (seconds: number) => {
      director.playClips(buildPlayOfTheGame(bestOf(events), lastOf(events)), "auto");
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
