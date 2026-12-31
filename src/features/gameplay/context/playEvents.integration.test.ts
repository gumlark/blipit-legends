import type { PitchEvent, PlayEvent, StealEvent } from "@feat/gameplay/context/playEvents";
import { derivePlayEvent, withPlayEvents } from "@feat/gameplay/context/playEvents";
import reducerFactory from "@feat/gameplay/context/reducer";
import { reinitSeed, restoreRng } from "@shared/utils/rng";
import { afterEach, describe, expect, it } from "vitest";

import { makeMatchupState, playGame } from "@test/helpers/broadcast";

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7919 + 3);

type FieldEvent = PitchEvent | StealEvent;
const isField = (e: PlayEvent): e is FieldEvent => e.kind === "pitch" || e.kind === "steal";

describe("derivePlayEvent over complete games", () => {
  afterEach(() => restoreRng(0));

  const games = SEEDS.map((seed) => playGame(seed));
  const fieldEvents = games.flatMap((g) => g.events.filter(isField));

  it("finishes every game and reports exactly one game-ending event", () => {
    for (const g of games) {
      expect(g.final.gameOver).toBe(true);
      const ends = g.events.filter((e) => isField(e) && e.endsGame);
      expect(ends).toHaveLength(1);
      expect(g.events[g.events.length - 1]).toBe(ends[0]);
    }
  });

  it("accounts for every run and every out", () => {
    for (const g of games) {
      const runs = [0, 0];
      let outs = 0;
      for (const e of g.events.filter(isField)) {
        runs[e.battingTeam] += e.runs;
        expect(e.moves.filter((m) => m.to === "home")).toHaveLength(e.runs);
        expect(e.moves.filter((m) => m.to === "out")).toHaveLength(e.outs);
        outs += e.outs;
        if (e.endsHalf) {
          expect(outs).toBe(3);
          outs = 0;
        } else {
          expect(e.after.outs).toBe(outs);
        }
      }
      expect(runs).toEqual(g.final.score);
    }
  });

  it("leaves runners on exactly the bases the simulator says are occupied", () => {
    for (const e of fieldEvents) {
      if (e.endsHalf) continue;
      const occupied = [0, 0, 0];
      for (const m of e.moves) if (typeof m.to === "number") occupied[m.to] = 1;
      expect(occupied).toEqual(e.after.baseLayout.map((b) => (b ? 1 : 0)));
    }
  });

  it("keeps each known runner's identity attached to their destination", () => {
    for (const e of fieldEvents) {
      if (e.endsHalf) continue;
      for (const m of e.moves) {
        const recorded = typeof m.to === "number" ? e.after.baseRunnerIds[m.to] : null;
        if (recorded && m.playerId) expect(m.playerId).toBe(recorded);
      }
    }
  });

  it("numbers events without gaps", () => {
    for (const g of games)
      expect(g.events.map((e) => e.seq)).toEqual(g.events.map((_, i) => i + 1));
  });

  it("covers steals, substitutions and every kind of pitch", () => {
    const all = games.flatMap((g) => g.events);
    const outcomes = new Set(all.map((e) => (e.kind === "pitch" ? e.outcome : e.kind)));
    for (const o of ["ball", "called_strike", "swinging_strike", "foul", "in_play", "steal"])
      expect(outcomes).toContain(o);
    expect(all.some((e) => e.kind === "pitching_change")).toBe(true);
  });

  it("gives every pitch the location recorded for that very pitch", () => {
    const pitches = games.flatMap((g) => g.events.filter((e) => e.kind === "pitch"));
    for (const e of pitches) {
      const record = e.after.atBatPitches!.at(-1)!;
      expect(record.pitchKey).toBe(e.before.pitchKey);
      expect(record.outcome).toBe(e.outcome);
      expect(e.location).toEqual(record.location);
    }
    const results = new Set(pitches.map((e) => e.result));
    for (const result of ["walk", "strikeout", "single"]) expect(results).toContain(result);
    expect(pitches.some((e) => e.contact === "bunt")).toBe(true);
    expect(pitches.some((e) => e.endsHalf)).toBe(true);
  });

  it("has no location for a pitch the simulator recorded none for", () => {
    const { before, after, seq } = games[0].events.find((e) => e.kind === "pitch")!;
    const unrecorded = { ...after, atBatPitches: undefined };
    const event = derivePlayEvent(before, games[0].actions[0], unrecorded, seq);
    expect(event).toMatchObject({ kind: "pitch", location: null });
  });

  it("does not depend on commentary wording", () => {
    const replay = (transform: (s: string) => string) => {
      reinitSeed("wording");
      const heard: string[] = [];
      const step = withPlayEvents(
        reducerFactory((a) => a.type === "log" && heard.push(transform(a.payload))),
      );
      let sim = { game: makeMatchupState(), events: [] as PlayEvent[], nextSeq: 1 };
      for (const a of games[0].actions) sim = step(sim, a);
      return sim;
    };
    expect(replay(() => "")).toEqual(replay((s) => s.toUpperCase()));
  });
});
