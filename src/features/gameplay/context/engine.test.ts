import { describe, expect, it, vi } from "vitest";

import { makeIdleEngine, WATCHING } from "@test/helpers/engine";
import { makeState } from "@test/testHelpers";

import type { GameEngine, NewGame } from "./engine";
import { applyChoices, createGameReducer, throwPitch } from "./engine";

const idle = { game: makeState(), events: [], nextSeq: 1, newGame: null };
const started: NewGame = { view: makeState({ teams: ["new", "new"] }), notes: [] };
const playing = { ...idle, newGame: started, game: started.view, nextSeq: 4 };
const teams: [string, string] = ["Foxes", "Kites"];
const setTeams = (engineSeed?: number) => ({
  type: "setTeams",
  payload: { teams, engineSeed },
});

const engineWith = (change: Partial<GameEngine> = {}): GameEngine =>
  makeIdleEngine({ start: () => started, ...change });

describe("createGameReducer", () => {
  it("starts the engine from the teams that were set, with the game's own seed", () => {
    const start = vi.fn(() => started);
    const reduce = createGameReducer({ current: engineWith({ start }) }, vi.fn());
    const sim = reduce(idle, setTeams(0));
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ teams }), 0);
    expect(sim).toMatchObject({ newGame: started, game: started.view });
  });

  it("only shows a game without a seed, and plays nothing in it", () => {
    const start = vi.fn(() => started);
    const reduce = createGameReducer({ current: engineWith({ start }) }, vi.fn());
    const sim = reduce(idle, setTeams());
    expect(start).not.toHaveBeenCalled();
    expect(sim).toMatchObject({ newGame: null, game: { teams } });
    expect(reduce(sim, throwPitch(WATCHING))).toBe(sim);
    expect(reduce(sim, applyChoices(WATCHING))).toBe(sim);
  });

  it("throws when the engine can't play the teams, for the page to say so", () => {
    const start = () => {
      throw new Error("no catcher");
    };
    const reduce = createGameReducer({ current: engineWith({ start }) }, vi.fn());
    expect(() => reduce(idle, setTeams(7))).toThrow("no catcher");
  });

  it("numbers the events, writes the lines, and changes nothing when nothing happened", () => {
    const next: NewGame = { view: makeState({ pitchKey: 5 }), notes: [] };
    const event = { kind: "shift" } as unknown as ReturnType<GameEngine["act"]>["events"][number];
    const act = vi.fn(() => ({ game: next, lines: ["One.", "Two."], events: [event, event] }));
    const log = vi.fn();
    const after = createGameReducer({ current: engineWith({ act }) }, log)(
      playing,
      throwPitch(WATCHING),
    );
    expect(log.mock.calls).toEqual([["One."], ["Two."]]);
    expect(after).toMatchObject({ newGame: next, game: next.view, nextSeq: 6 });
    expect(after.events.map(({ seq }) => seq)).toEqual([4, 5]);

    const still = createGameReducer({ current: engineWith() }, log);
    expect(still(playing, { type: "skip_decision" })).toBe(playing);
  });

  it.each(["reset", "restore_game", "setTeams"])("%s takes the game off the screen", (type) => {
    const act = vi.fn();
    const reduce = createGameReducer({ current: engineWith({ act }) }, vi.fn());
    const after = reduce(playing, { type, payload: { teams } });
    expect(after.newGame).toBeNull();
    expect(after.events.map(({ kind, seq }) => `${kind} ${seq}`)).toEqual(["session 4"]);
    expect(act).not.toHaveBeenCalled();
  });
});
