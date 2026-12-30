import { advance, type Situation } from "@blipit/engine";
import LineScore from "@feat/gameplay/components/LineScore";
import PlayAnnouncer from "@feat/gameplay/components/PlayAnnouncer";
import PlayByPlay from "@feat/gameplay/components/PlayByPlay";
import { showNewGame, throwPitch } from "@feat/gameplay/context/engine";
import {
  type ContextValue,
  GameProviderWrapper,
  useGameContext,
} from "@feat/gameplay/context/index";
import { gameEngine } from "@feat/gameplay/engineAdapter";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  type EngineGameFixture,
  gameBeforePickoffs,
  startEngineGame,
  WATCHING,
} from "@test/helpers/engine";

import { nextSwing } from "./pitchNotes";

vi.mock("@shared/hooks/useTeamWithRoster", () => ({ useTeamWithRoster: () => null }));

const runner = (id: string) => ({ id, pitcher: "H-arm1", earned: true });

/** Keep the first real delivery on the chart, then put the last hitter on base. */
const ready = (seed: number, change?: (now: Situation) => void) => {
  const game = startEngineGame(seed);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { balls: 2, strikes: 1, outs: 0, asked: ["met"] });
    now.bases = [runner("A9"), null, null];
    change?.(now);
  });
  return game;
};

const play = (game: EngineGameFixture) => {
  const before = game.view();
  const { notes, running } = game.session();
  const seq = game.events().at(-1)!.seq;
  const lines = game.log.length;
  const after = game.pitch();
  const events = game.events().filter((e) => e.seq > seq);
  expect(events).toHaveLength(1);
  const [event] = events;
  if (event.kind !== "pickoff") throw Error(`Expected a throw to a base, received ${event.kind}`);
  expect(event.seq).toBe(seq + 1);
  expect(event.before.plays).toEqual(before.plays);
  expect(event.after.plays).toEqual(after.plays);
  expect(event.after.plays).toHaveLength((before.plays?.length ?? 0) + 1);
  expect(game.log.slice(lines).join(" ")).not.toMatch(
    /intentional walk|steal|bunt|strike|wild pitch/i,
  );
  expect(game.session().running.game.now.pitchNo).toBe(running.game.now.pitchNo);
  expect(game.session().notes).toBe(notes);
  expect(after.pitchKey).toBe(before.pitchKey);
  expect(after.atBatPitches).toBe(before.atBatPitches);
  expect(after.pitcherPitchCount).toEqual(before.pitcherPitchCount);
  expect(after.pitcherBattersFaced).toEqual(before.pitcherBattersFaced);
  expect(after.batterIndex).toEqual(before.batterIndex);
  expect(after.playLog).toEqual(before.playLog);
  expect(after.outLog).toEqual(before.outLog);
  if (!event.endsHalf)
    expect(after).toMatchObject({ balls: before.balls, strikes: before.strikes });
  return event;
};

describe("throws to a base between pitches", () => {
  it("keeps the full count during a natural pickoff in a seeded exhibition", () => {
    const game = gameBeforePickoffs(
      ([{ before, pickoff }]) =>
        before.balls === 3 && before.strikes === 2 && pickoff.result === "return",
    );
    const { pitchKey } = game.view();
    expect(pitchKey).toBeGreaterThan(0);
    const event = play(game);
    expect(event).toMatchObject({
      pickoff: { result: "return" },
      before: { balls: 3, strikes: 2, pitchKey },
      after: { balls: 3, strikes: 2, pitchKey },
    });
  });

  it("publishes consecutive throws with distinct sequences at the same pitch number", () => {
    const game = gameBeforePickoffs(
      ([one, two]) => one.pickoff.attempt === 1 && two.pickoff.attempt === 2,
      { throws: 2 },
    );
    const first = play(game);
    const second = play(game);
    expect(first.pickoff.attempt).toBe(1);
    const { base, runner: held } = first.pickoff;
    expect(second.pickoff).toMatchObject({ base, attempt: 2, runner: held });
    expect(second.seq).toBe(first.seq + 1);
    expect(second.before.pitchKey).toBe(first.before.pitchKey);
    expect(second.before.plays).toEqual(first.after.plays);
  });

  it("waits for the ruling across advances, publishes the recorded race once and keeps the next delivery separate", () => {
    const game = ready(13, (now) => {
      now.going = "A9";
    });
    const pending = advance(game.session().running.game, { until: "phase" });
    const move = pending.events.find((e) => e.type === "pickoff");
    expect(move?.pickoff.result).toBe("return");
    expect(pending.events.some((e) => e.type === "playOver")).toBe(false);
    expect(nextSwing(pending.game)).toBeNull();
    const event = play(game);
    expect(event.pickoff).toEqual(move?.pickoff);
    expect(event.pickoff.readTick).toBeLessThan(event.pickoff.returnTick);
    expect(event.moves).toEqual([{ playerId: "A9", from: 0, to: 0 }]);
    expect(event.after.plays?.at(-1)?.text).toContain("back safely");
    expect(game.session().running.game.now.going).toBe("A9");
    const next = game.pitch();
    expect(next.pitchKey).toBe(event.before.pitchKey + 1);
    expect(next.atBatPitches).toHaveLength(2);
    expect(game.session().notes.at(-1)?.pitchKey).toBe(event.before.pitchKey);
  });

  it("scores a pickoff out without charging a caught stealing or ending the turn at bat", () => {
    const event = play(ready(2077));
    expect(event).toMatchObject({
      outs: 1,
      runs: 0,
      endsHalf: false,
      pickoff: { result: "out" },
      moves: [{ playerId: "A9", from: 0, to: "out", outAt: 0 }],
    });
    expect(event.after.outs).toBe(1);
    expect(event.after.baseRunnerIds).toEqual([null, null, null]);
    expect(event.after.pitcherGameLog[1][0]).toMatchObject({
      outsPitched: 1,
      pitchesThrown: 1,
      battersFaced: 0,
      walksAllowed: 0,
    });
    expect(event.after.plays?.at(-1)).toMatchObject({
      tag: "PO",
      text: "A DH is picked off at first",
    });
  });

  it("closes the half on a third out at first and leaves the same hitter due up", () => {
    const event = play(
      ready(2077, (now) => {
        now.outs = 2;
      }),
    );
    expect(event).toMatchObject({
      endsHalf: true,
      endsGame: false,
      after: { atBat: 1, outs: 0, balls: 0, strikes: 0 },
    });
    expect(event.after.plays?.at(-1)).toMatchObject({ inning: 1, half: 0, tag: "PO" });
  });

  it("does not charge an error for a dropped throw when the runner stays put", () => {
    const { pickoff, after, before } = play(ready(1461));
    expect(pickoff).toMatchObject({ miss: "drop", result: "return" });
    expect(after.errorLog).toEqual(before.errorLog);
    expect(after.baseRunnerIds).toEqual(before.baseRunnerIds);
  });

  it("uses the awarded base on a wild throw", () => {
    const { pickoff, after, moves } = play(ready(178));
    expect(pickoff).toMatchObject({ result: "advance", miss: "throw" });
    expect(pickoff.recoveredBy).toBeDefined();
    expect(pickoff.recoveryTick).toBeGreaterThan(pickoff.catchTick);
    expect(pickoff.advanceTick).toBeGreaterThan(pickoff.returnTick);
    expect(moves).toEqual([{ playerId: "A9", from: 0, to: 1 }]);
    expect(after.baseRunnerIds).toEqual([null, "A9", null]);
    expect(after.errorLog).toMatchObject([
      { playerId: "H-arm1", team: 1, position: "P", kind: "throw" },
    ]);
    expect(after.plays?.at(-1)).toMatchObject({ tag: "E", runs: 0 });
    expect(after.plays?.at(-1)?.text).toContain("A DH advances to second");
  });

  it("advances even unforced runners on a failed third disengagement without adding an error", () => {
    const { pickoff, after, moves } = play(
      ready(3716, (now) => {
        now.disengagements = 2;
        now.bases = [runner("A8"), null, runner("A9")];
      }),
    );
    expect(pickoff).toMatchObject({ attempt: 3, result: "excessDisengagement" });
    expect(moves).toEqual([
      { playerId: "A9", from: 2, to: "home" },
      { playerId: "A8", from: 0, to: 1 },
    ]);
    expect(after.baseRunnerIds).toEqual([null, "A8", null]);
    expect(after.score).toEqual([1, 0]);
    expect(after.errorLog).toEqual([]);
    expect(after.plays?.at(-1)?.text).toContain("Disengagement violation");
    expect(after.plays?.at(-1)?.text).toContain("A DH scores and A RF advances to second");
  });

  it("shows the unearned run and error in Classic and announces the play with the new score", () => {
    const game = ready(77168, (now) => {
      now.bases = [null, null, runner("A9")];
    });
    let live!: ContextValue;
    const Screens = () => {
      live = useGameContext();
      return (
        <>
          <LineScore />
          <PlayByPlay />
          <PlayAnnouncer />
        </>
      );
    };
    localStorage.removeItem("playByPlayEveryPitch");
    render(
      <GameProviderWrapper gameEngine={gameEngine}>
        <Screens />
      </GameProviderWrapper>,
    );
    act(() => live.dispatch(showNewGame(game.session())));
    expect(screen.getByTestId("play-announcer")).toBeEmptyDOMElement();
    act(() => live.dispatch(throwPitch(WATCHING)));
    expect(live.pitchKey).toBe(game.view().pitchKey);
    expect(live.pitcherGameLog[1][0]).toMatchObject({ runsAllowed: 1, unearnedRuns: 1 });
    const rows = within(screen.getByRole("table", { name: "Runs by inning" })).getAllByRole("row");
    const totals = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .slice(-3)
        .map((td) => td.textContent);
    expect(totals(rows[1])).toEqual(["1", "0", "0"]);
    expect(totals(rows[2])).toEqual(["0", "0", "1"]);
    expect(
      screen.getByRole("status", { name: /Count: 2 balls, 1 strike, 0 outs/ }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("play-lines")).toHaveTextContent(
      /pickoff attempt at third.+A DH scores.*\+1 run/,
    );
    expect(screen.getByTestId("play-announcer")).toHaveTextContent(
      /A DH scores\. Visitors 1, Hosts 0\./,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show every pitch" }));
    expect(screen.getByTestId("play-by-play-log")).toHaveTextContent("Error on H Arm 1.");
    expect(screen.getByTestId("play-by-play-log")).toHaveTextContent("One run scores!");
    fireEvent.click(screen.getByRole("button", { name: "Show plays only" }));
  });

  it("still charts a real intentional walk without creating a swing note", () => {
    const game = ready(5, (now) => {
      Object.assign(now, { inning: 8, score: [2, 3], balls: 0, strikes: 0, outs: 2 });
      now.teams[0].up = 4;
      now.bases = [null, runner("A3"), null];
    });
    const before = game.pitch({ managerMode: true, managedTeam: 1 });
    expect(before.pendingDecision?.kind).toBe("ibb");
    const notes = game.session().notes;
    const after = game.send({ type: "intentional_walk" });
    expect(after.pitchKey).toBe(before.pitchKey + 1);
    expect(after.atBatPitches).toMatchObject([{ outcome: "intentional_walk", batterId: "A5" }]);
    expect(after.plays?.at(-1)?.tag).toBe("IBB");
    expect(game.session().notes).toBe(notes);
    expect(game.events().at(-1)).toMatchObject({
      kind: "pitch",
      outcome: "intentional_walk",
      result: "walk",
    });
  });
});
