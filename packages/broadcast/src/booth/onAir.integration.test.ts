import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { isSubstitution } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { RATE } from "../director/Director";
import type { PlayScript } from "../timeline/playScript";
import { timedScript } from "./testing/pictureTimes";
import type { AiredBeat } from "./testing/transcript";
import { airScripts, filmPlays, makeNamedMatchup, RUN_WORDS } from "./testing/transcript";

/** What matters most in whole games, with the beats and the times the 3D view really gives it. */
const PACES = ["realistic", "brisk", "fast"] as const;
const SEEDS = [1, 2, 3];
/** At Fast, three events within two seconds can crowd one out. */
const MISSED = 0.1;

const game = (seed: number) => {
  const initial = makeNamedMatchup(seed);
  return { initial, events: playGame(seed, initial, DEFAULT_MANAGER_DECISION_VALUES).events };
};
type Pace = (typeof PACES)[number];
/** The film of one play, picked up where the play before it left everyone. */
const filmOf = (events: PlayEvent[], i: number, pacing: Pace) =>
  filmPlays(events.slice(Math.max(0, i - 1), i + 1), pacing).pop()!;

/** Films of the plays that these tests look at. The others only take their usual time. */
const filmHalf = (seed: number, half: number, pacing: Pace) =>
  game(seed).events.flatMap((event, i, events) => {
    if (Math.floor((2 * i) / events.length) !== half) return [];
    const isLookedAt = isSubstitution(event) || (event.kind === "pitch" && event.runs > 0);
    return [isLookedAt ? filmOf(events, i, pacing) : timedScript(event, events[i - 1], pacing)];
  });
/** Enough to find a beat that went wrong. */
const inWords = ({ event, request, lines }: AiredBeat) =>
  `#${event.seq} ${request.available.toFixed(1)} s: ${lines.map(({ text }) => text).join(" / ")}`;
const isRun = (beat: AiredBeat): beat is AiredBeat & { event: PitchEvent } =>
  beat.beat === "result" && beat.event.kind === "pitch" && beat.event.runs > 0;

describe.each(PACES)("the usual times of the picture, at the %s pace", (pacing) => {
  const kindOf = (event: PlayEvent) =>
    event.kind === "pitch"
      ? `${event.result ?? event.outcome}${event.endsHalf ? ", last out" : ""}`
      : event.kind;
  /** Seconds before the first beat, and from each beat to the next or to the end of the play. */
  const beatsOf = (script: PlayScript) => {
    const cues = script.cues.filter((cue) => cue.kind === "booth");
    return [
      { beat: `before ${cues[0].beat}`, lasts: cues[0].t / RATE[pacing] },
      ...cues.map(({ beat, t }, i) => ({
        beat,
        lasts: ((cues[i + 1]?.t ?? script.duration) - t) / RATE[pacing],
      })),
    ];
  };

  it("are those of real films, so that tests of the announcers can do without one", () => {
    const { events } = game(1);
    const kinds = new Set<string>();
    const plays = events.flatMap((event, i) => {
      const opens = event.battingTeam !== events[i - 1]?.battingTeam;
      const isFirst = !kinds.has(kindOf(event));
      if (!opens && !isFirst && !isSubstitution(event) && i % 10 > 0) return [];
      kinds.add(kindOf(event));
      return [
        {
          kind: kindOf(event),
          film: beatsOf(filmOf(events, i, pacing)),
          usual: beatsOf(timedScript(event, events[i - 1], pacing)),
        },
      ];
    });
    const named = (beats: { beat: string }[]) => beats.map(({ beat }) => beat).join();
    const same = plays.filter(({ film, usual }) => named(film) === named(usual));
    expect(same.length / plays.length).toBeGreaterThan(0.9);

    const pairs = same.flatMap(({ kind, film, usual }) =>
      film.map(({ beat, lasts }, i) => ({ beat, kind, lasts, usual: usual[i].lasts })),
    );
    const compare = (
      some: typeof pairs,
      nameOf: (pair: (typeof pairs)[number]) => string,
      least: number,
    ) => {
      for (const name of new Set(some.map(nameOf))) {
        const his = some.filter((pair) => nameOf(pair) === name);
        const mean = (pick: (pair: (typeof his)[number]) => number) =>
          his.reduce((sum, pair) => sum + pick(pair), 0) / his.length;
        const [film, usual] = [mean(({ lasts }) => lasts), mean((pair) => pair.usual)];
        expect(Math.abs(film - usual), `${name}: ${film.toFixed(1)} s on film`).toBeLessThan(
          Math.max(least, usual * 0.25),
        );
      }
    };
    compare(pairs, ({ beat }) => beat, 0.6);
    // Only a play or two of most kinds, so each may be further off than all of them together.
    const played = pairs.filter(({ beat }) => /^(contact|result|aftermath)$/.test(beat));
    compare(played, ({ beat, kind }) => `${beat} of ${kind}`, pacing === "fast" ? 1 : 1.6);
  });
});

describe.each(PACES)("the booth on the air, at the %s pace", (pacing) => {
  const beats: AiredBeat[] = [];
  const style = pacing === "brisk" ? "radio" : "television";
  // Half a game a step, so that no step is long on a slow computer.
  for (const seed of SEEDS) {
    const scripts: PlayScript[] = [];
    for (const half of [0, 1]) beforeAll(() => void scripts.push(...filmHalf(seed, half, pacing)));
    beforeAll(() => {
      beats.push(...airScripts(scripts, game(seed).initial, { pacing, style }));
    });
  }

  it("announces every new pitcher and pinch-hitter only once", () => {
    expect(beats.some(({ event }) => event.kind === "defensive_shift")).toBe(false);
    const all = ["pitching_change", "pinch_hitter"].map((kind) =>
      beats.filter(({ event }) => event.kind === kind),
    );
    for (const moves of all) expect(moves.length).toBeGreaterThan(3);
    // Counted together: a handful of pitching changes is too few for a share of them.
    const moves = all.flat();
    expect(new Set(moves.map(({ event }) => event)).size).toBe(moves.length);
    const lost = moves.filter(({ heard }) => heard[0]?.speaker !== "play_by_play");
    expect(lost.length / moves.length, lost.map(inWords).join("\n")).toBeLessThan(MISSED);
  });

  it("mentions every run", () => {
    const runs = beats.filter(isRun).filter(({ event }) => !event.endsGame);
    expect(runs.length).toBeGreaterThan(10);
    const said = ({ heard }: AiredBeat) => heard.map(({ text }) => text).join(" ");
    const unsaid = runs.map(said).filter((text) => !RUN_WORDS.test(text));
    expect(unsaid.length / runs.length, unsaid.join("\n")).toBeLessThan(MISSED);
  });

  it.runIf(pacing === "realistic")(
    "gives the score when the game is tied or the lead changes",
    () => {
      const swings = beats.filter(isRun).filter(({ event: { before, after, battingTeam: us } }) => {
        const lead = ({ score }: typeof before) => score[us] - score[1 - us];
        return lead(before) <= 0 && lead(after) >= 0;
      });
      expect(swings.length).toBeGreaterThan(3);
      const told = swings.filter(({ event, heard }) => event.endsGame || heard.length > 1);
      expect(told.length / swings.length).toBeGreaterThan(0.8);
    },
  );
});
