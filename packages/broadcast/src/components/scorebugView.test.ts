import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { makeMatchupState, playGame } from "@test/helpers/broadcast";
import { startEngineGame } from "@test/helpers/engine";

import { EMPTY_HISTORY } from "./graphics/atBatHistory";
import { buildGraphics } from "./graphics/buildGraphics";
import { describeSituation, pitchReading, scorebugView, thirdOutView } from "./scorebugView";

describe("scorebugView", () => {
  it("describes a full situation in words", () => {
    const state = makeMatchupState();
    const [first, , third] = state.lineupOrder[1];
    const view = scorebugView({
      ...state,
      atBat: 1,
      inning: 11,
      score: [4, 3],
      balls: 3,
      strikes: 1,
      outs: 2,
      baseLayout: [1, 0, 1],
      baseRunnerIds: [first, null, third],
      batterIndex: [0, 4],
      pitcherPitchCount: [1, 55],
    });
    expect(describeSituation(view, ["Harbor Kites", "Mesa Foxes"])).toBe(
      "Bottom of the 11th. Harbor Kites 4, Mesa Foxes 3. 3 balls, 1 strike, 2 outs. " +
        "Catcher on first, Second Baseman on third. Shortstop batting. " +
        "Starting Pitcher pitching, 1 pitch.",
    );
  });

  it("keeps an occupied base occupied when the runner is unknown", () => {
    const view = scorebugView({ ...makeMatchupState(), baseLayout: [0, 1, 0] });
    expect(view.bases[1]).toEqual({ occupied: true, runner: "Runner" });
  });
});

describe("thirdOutView", () => {
  const { events } = playGame(7);
  const halfEnders = events.filter((e) => "endsHalf" in e && e.endsHalf && e.outs > 0);

  it("holds the original matchup and pitch count on a pickoff that ends the half", () => {
    const game = startEngineGame(2077);
    game.pitch();
    game.arrange((now) => {
      Object.assign(now, { balls: 2, strikes: 1, outs: 2, asked: ["met"] });
      now.bases = [{ id: "A9", pitcher: "H-arm1", earned: true }, null, null];
    });
    game.pitch();
    const event = game.events().at(-1)!;
    expect(event.kind).toBe("pickoff");
    const before = scorebugView(event.before);
    expect(thirdOutView(event)).toMatchObject({
      half: before.half,
      inning: before.inning,
      outs: 3,
      balls: 0,
      strikes: 0,
      batter: before.batter,
      pitcher: before.pitcher,
      pitchCount: before.pitchCount,
      bases: Array(3).fill({ occupied: false, runner: null }),
    });
  });

  it("holds the finished half with three outs", () => {
    expect(halfEnders.length).toBeGreaterThan(15);
    for (const event of halfEnders) {
      expect(thirdOutView(event)).toMatchObject({
        inning: event.inning,
        half: event.battingTeam,
        outs: 3,
        score: event.after.score,
        final: false,
      });
    }
  });

  it("does not apply to any other event", () => {
    for (const event of events.filter((e) => !halfEnders.includes(e))) {
      expect(thirdOutView(event)).toBeNull();
    }
  });
});

describe("pitchReading", () => {
  it("reads every pitch of a game, the ones with a steal too", () => {
    const plays = new Map<number, PlayEvent>();
    for (const seed of [11, 12, 13]) {
      const game = startEngineGame(seed);
      const add = () => game.events().forEach((e) => plays.set(seed * 1e4 + e.seq, e));
      game.playOut(add);
    }
    const kinds = new Set<string>();
    for (const play of plays.values()) {
      const thrown = play.kind === "pitch" && play.outcome !== "intentional_walk";
      if (!thrown && play.kind !== "steal") {
        expect(pitchReading(play)).toBeNull();
        continue;
      }
      kinds.add(play.kind);
      expect(pitchReading(play)).toMatch(/^\d+ mph [A-Z]/);
      const card = buildGraphics(play, EMPTY_HISTORY).find(({ kind }) => kind === "pitch");
      // The score box names it already.
      if (card) expect(card.detail).toBeNull();
    }
    expect([...kinds].sort()).toEqual(["pitch", "steal"]);
  });

  it("has nothing to say about a pitch without a reading", () => {
    const event = playGame(7).events.find(({ kind }) => kind === "pitch")!;
    const pitches = event.after.atBatPitches?.map(({ reading: _, ...pitch }) => pitch);
    const before = { ...event.before, atBatPitches: pitches };
    const after = { ...event.after, atBatPitches: pitches };
    expect(pitchReading({ ...event, before, after } as PlayEvent)).toBeFalsy();
  });
});
