import type { PlayEvent, State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import { looksDeep, tension } from "./crowdBefore";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

/** Set to go through 200 games instead of two. */
const GAMES = process.env.BROADCAST_STRESS ? 200 : 2;
vi.setConfig({ testTimeout: GAMES * 60_000, hookTimeout: 300_000 });

type Before = Parameters<typeof tension>[0];
const at = (part: Partial<Omit<Before, "baseLayout">> & { on?: number[] }): number => {
  const { on = [], ...rest } = part;
  const baseLayout = [1, 2, 3].map((base) => (on.includes(base) ? 1 : 0)) as State["baseLayout"];
  return tension({ outs: 0, strikes: 0, inning: 3, score: [0, 0], atBat: 1, ...rest, baseLayout });
};

describe("how loudly the stands wait for a pitch", () => {
  it.each([
    ["an ordinary pitch", {}, 0],
    ["two outs early, nobody on", { outs: 2 }, 0],
    ["two outs early, a runner on second", { outs: 2, on: [2] }, 0],
    ["two strikes, a runner on first", { strikes: 2, on: [1] }, 0],
    ["two strikes, a runner on second", { strikes: 2, on: [2] }, 0.55],
    ["two strikes, a runner on third", { strikes: 2, on: [3] }, 0.55],
    ["the home pitcher one strike from ending the inning", { outs: 2, strikes: 2, atBat: 0 }, 0.3],
    ["the home hitter down to the last strike of an inning", { outs: 2, strikes: 2 }, 0],
    ["two outs and two strikes late in a close game", { inning: 7, outs: 2, strikes: 2 }, 0.7],
    ["the tying run on second in the eighth", { inning: 8, score: [1, 0], on: [2] }, 0.55],
    ["the last out of a save", { inning: 9, outs: 2, score: [3, 0] }, 0.7],
    ["the winning run on third in extra innings", { inning: 11, on: [3] }, 0.55],
    ["two strikes on them", { inning: 11, strikes: 2, on: [3] }, 0.7],
    ["the last out of a rout", { inning: 9, outs: 2, score: [9, 1] }, 0],
    ["the ninth, nobody on, nobody out", { inning: 9 }, 0],
  ] as const)("%s", (_, state, loud) => {
    expect(at(state as Parameters<typeof at>[0])).toBe(loud);
  });
});

describe("a ball that looks as if it could leave the park", () => {
  const hit = (contact: string, launch?: { speed: number; angle: number }) =>
    looksDeep({ contact, recorded: launch && { launch } } as unknown as PitchEvent);

  it("is a fly ball, or a hard drive with some lift", () => {
    expect(hit("deep_fly")).toBe(true);
    expect(hit("line_drive", { speed: 47.8, angle: 24 })).toBe(true);
    expect(hit("line_drive", { speed: 47.8, angle: 11 })).toBe(false);
    expect(hit("line_drive", { speed: 36, angle: 24 })).toBe(false);
    expect(hit("line_drive")).toBe(false);
    expect(hit("hard_grounder", { speed: 48, angle: 5 })).toBe(false);
  });
});

describe("whole games", () => {
  let games: PlayEvent[][];
  beforeAll(async () => {
    games = [];
    for (const seed of [42, 7].slice(0, GAMES)) games.push(await playEngineGame(seed));
  });

  it("nothing from the stands gives a play away, and most pitches are quiet", async () => {
    const early: string[] = [];
    let pitches = 0;
    let loud = 0;
    for (let i = 0; i < GAMES; i++) {
      const events = games[i] ?? (await playEngineGame(1000 + i));
      let stage: Stage | null = null;
      for (const event of events) {
        const script = buildPlayScript(event, { stage, pacing: "realistic" });
        stage = stageAfter(script);
        const before = script.cues.filter((cue) => cue.t < script.revealAt);
        const heard = before.flatMap((cue) => (cue.kind === "crowd" ? [cue.reaction] : []));
        // A hitter who is hit by a pitch is there for everybody to see.
        const plunked = event.kind === "pitch" && event.recorded?.call === "hitBatter";
        const allowed = ["anticipate", "gasp", "stretch", ...(plunked ? ["boo"] : [])];
        for (const reaction of heard)
          if (!allowed.includes(reaction)) early.push(`${i} #${event.seq} ${reaction}`);
        const waits = event.kind === "pitch" || event.kind === "steal" || event.kind === "pickoff";
        const isWaved = event.kind === "pitch" && event.outcome === "intentional_walk";
        if (waits && !isWaved && tension(event.before) > 0)
          expect(heard, `${i} #${event.seq}`).toContain("anticipate");
        if (event.kind !== "pitch") continue;
        pitches++;
        if (tension(event.before) > 0) loud++;
        if (event.outcome === "in_play")
          expect(heard.includes("gasp"), `${i} #${event.seq}`).toBe(looksDeep(event));
      }
      await takeTurn();
    }
    expect(early).toEqual([]);
    expect(loud).toBeGreaterThan(0);
    if (GAMES > 2) console.info(`${pitches} pitches, ${loud} with noise before them`);
    expect(loud / pitches).toBeLessThan(0.25);
  });
});
