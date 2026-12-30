import { describe, expect, it, vi } from "vitest";

import { makeIdleEngine, WATCHING } from "@test/helpers/engine";
import { makeState } from "@test/testHelpers";

import type { GameEngine, NewGame } from "./engine";
import { applyChoices, throwPitch, withEngine } from "./engine";
import type { SimulationState } from "./playEvents";

const classicGame = makeState({ teams: ["classic", "classic"] });
const classic = vi.fn(
  (sim: SimulationState): SimulationState => ({ ...sim, game: { ...classicGame } }),
);
const idle = { game: makeState(), events: [], nextSeq: 1, newGame: null };
const started: NewGame = { view: makeState({ teams: ["new", "new"] }), notes: [] };
const setTeams = (engineSeed?: number) => ({ type: "setTeams", payload: { engineSeed } });

const engineWith = (change: Partial<GameEngine> = {}): GameEngine =>
  makeIdleEngine({ start: () => started, ...change });

describe("withEngine", () => {
  it("keeps the team setup without starting a session when no seed is supplied", () => {
    const start = vi.fn(() => started);
    const reduce = withEngine(classic, { current: engineWith({ start }) }, vi.fn());
    const sim = reduce(idle, setTeams());
    expect(start).not.toHaveBeenCalled();
    expect(sim).toMatchObject({ newGame: null, game: { teams: ["classic", "classic"] } });
    expect(reduce(sim, throwPitch(WATCHING))).toBe(sim);
    expect(reduce(sim, applyChoices(WATCHING))).toBe(sim);
  });

  it("starts a session with the selected teams and the supplied seed, even zero", () => {
    const start = vi.fn(() => started);
    const reduce = withEngine(classic, { current: engineWith({ start }) }, vi.fn());
    const sim = reduce(idle, setTeams(0));
    expect(start).toHaveBeenCalledWith(classicGame, 0);
    expect(sim).toMatchObject({ newGame: started, game: started.view });
  });

  it("preserves setup when the optional test adapter is absent or rejects the teams", () => {
    const broken = engineWith({
      start: () => {
        throw new Error("no catcher");
      },
    });
    for (const current of [null, broken]) {
      const sim = withEngine(classic, { current }, vi.fn())(idle, setTeams(7));
      expect(sim).toMatchObject({ newGame: null, game: { teams: ["classic", "classic"] } });
    }
  });

  it("numbers the events, writes the lines, and changes nothing when nothing happened", () => {
    const next: NewGame = { view: makeState({ pitchKey: 5 }), notes: [] };
    const event = { kind: "shift" } as unknown as ReturnType<GameEngine["act"]>["events"][number];
    const act = vi.fn(() => ({ game: next, lines: ["One.", "Two."], events: [event, event] }));
    const log = vi.fn();
    const reduce = withEngine(classic, { current: engineWith({ act }) }, log);
    const sim = { ...idle, newGame: started, game: started.view, nextSeq: 4 };
    const after = reduce(sim, throwPitch(WATCHING));
    expect(log.mock.calls).toEqual([["One."], ["Two."]]);
    expect(after).toMatchObject({ newGame: next, game: next.view, nextSeq: 6 });
    expect(after.events.map(({ seq }) => seq)).toEqual([4, 5]);

    const still = withEngine(classic, { current: engineWith() }, log);
    expect(still(sim, { type: "skip_decision" })).toBe(sim);
  });

  it.each(["reset", "restore_game", "setTeams"])("clears the active session on %s", (type) => {
    const act = vi.fn();
    const reduce = withEngine(classic, { current: engineWith({ act }) }, vi.fn());
    const sim = { ...idle, newGame: started, game: started.view };
    expect(reduce(sim, { type, payload: {} })).toMatchObject({ newGame: null });
    expect(act).not.toHaveBeenCalled();
  });
});
