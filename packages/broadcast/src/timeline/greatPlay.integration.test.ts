import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import type { AiredBeat } from "../booth/testing/transcript";
import { airGame, makeNamedMatchup } from "../booth/testing/transcript";
import { hasAdvance } from "../booth/writer/advances";
import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";

const SEEDS = [1, 2];
/** That the inning or the game is over. */
const CLOSES = /inning|side|three out|aboard|left on|strands|ball game|it's over|final out/i;
const wordsOf = ({ heard }: AiredBeat) => heard.map(({ text }) => text).join(" ");

describe("great plays, in a game or two", () => {
  const outs: { event: PitchEvent; script: PlayScript }[] = [];
  /** The plays that are great or move a runner up, as they are heard before the next one. */
  const aired: (AiredBeat & { great: boolean })[] = [];
  beforeAll(() => {
    for (const seed of SEEDS) {
      const initial = makeNamedMatchup(seed);
      const { events } = playGame(seed, initial);
      events.forEach((event, i) => {
        if (event.kind !== "pitch" || !event.contact || !event.outs) return;
        const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
        outs.push({ event, script });
        const great = !!script.hit?.great;
        if (event.runs || !(great || hasAdvance(event))) return;
        const beats = airGame(events.slice(i, i + 2), initial);
        aired.push(...beats.filter((b) => b.event === event).map((b) => ({ ...b, great })));
      });
    }
  }, 60_000);

  const great = () => outs.filter(({ script }) => script.hit?.great);

  it("stand out: a few a game, and most outs are routine", () => {
    expect(great().length / SEEDS.length).toBeGreaterThan(2);
    expect(great().length / SEEDS.length).toBeLessThan(9);
    expect(great().length / outs.length).toBeLessThan(0.35);
  });

  it("are called to the end before anybody talks about them", () => {
    const calls = aired.filter(({ beat, great }) => beat === "result" && great);
    expect(calls.filter(({ lines, heard }) => lines.length > 0 && !heard.length)).toEqual([]);
  });

  it("still close the inning and the game", () => {
    const last = aired.filter(
      ({ beat, great, event }) =>
        beat === "result" && great && event.kind === "pitch" && event.endsHalf,
    );
    expect(last.length).toBeGreaterThan(3);
    const closed = last.filter((beat) => CLOSES.test(wordsOf(beat)));
    expect(closed.length / last.length).toBeGreaterThan(0.8);
  });

  it("are over before the runner who tagged up is called, and he is nearly always called", () => {
    const plays = aired.filter(
      ({ beat, event }) => beat === "result" && event.kind === "pitch" && hasAdvance(event),
    );
    expect(plays.length).toBeGreaterThan(5);
    const silent = plays.filter((beat) => !/third|second|move/.test(wordsOf(beat)));
    expect(silent.length / plays.length).toBeLessThan(0.1);
    const catches = aired.filter(({ beat }) => beat === "caught");
    expect(catches.length).toBeGreaterThan(0);
    expect(catches.filter(({ heard }) => !heard.length)).toEqual([]);
  });

  it("leave every cue inside its own play", () => {
    const late = great().flatMap(({ script }) =>
      script.cues.filter(({ t, kind }) => kind === "booth" && t > script.duration),
    );
    expect(late).toEqual([]);
  });
});
