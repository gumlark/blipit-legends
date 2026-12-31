import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it, vi } from "vitest";

import { Director, REPLAY_COMES_IN } from "../director/Director";
import { replaysFor } from "../director/replays";
import type { Highlight } from "./bestPlays";
import { rememberPlays } from "./bestPlays";
import { buildPlayOfTheGame } from "./buildReel";
import { game } from "./story.testHelper";

const LIKE_TV = { pacing: "realistic", enabled: true, deciding: false } as const;
const bestOf = (events: PlayEvent[]) => ({ plays: rememberPlays([], events), partial: false });
const lastOf = (events: PlayEvent[]) => events[events.length - 1] as Highlight;

const HOMER = game[2];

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
});
