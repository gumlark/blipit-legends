import { openSaved, type Running } from "@blipit/engine";
import { problemsIn } from "@blipit/engine/testing";
import { computePitcherGameStats } from "@feat/careerStats/utils/computePitcherGameStats";
import { throwPitch } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/index";
import { checkGameInvariants } from "@feat/gameplay/context/invariants";
import { findPitchersOfRecord } from "@feat/leagues/utils/pitchersOfRecord";
import { computeBattingStatsFromLogs } from "@shared/utils/stats/computeBattingStatsFromLogs";
import { describe, expect, it } from "vitest";

import { makeEngineTeams, startEngineGame, WATCHING } from "@test/helpers/engine";
import { simulateGame } from "@test/helpers/simulateGame";

import { type CarriedGame, carryOver } from "./carryOver";
import { gameEngine } from "./session";
import type { Session } from "./sessionType";

const SEED = 77;

/** Collect snapshots throughout a game with both managers making decisions. */
const statesOf = (seed: number): State[] => {
  const states: State[] = [];
  const roles = (side: string) =>
    Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${side}-arm${n}`, n % 4 === 1 ? "SP" : "RP"]));
  simulateGame({
    seed,
    setup: makeEngineTeams(),
    pitcherRoles: [roles("A"), roles("H")],
    onStep: ({ after }) => void states.push(after),
  });
  return states;
};

/** Through the file or database, as every carried game goes. */
const reopen = ({ game, view }: CarriedGame): Session => {
  const opened = openSaved(JSON.parse(JSON.stringify(game)));
  if (!opened.ok) throw new Error(`not opened: ${opened.why}`);
  return { running: opened.running, view, closed: [], notes: [] };
};

const playOut = (session: Session, afterPitch: (view: State) => void = () => {}): Session => {
  let now = session;
  for (let i = 0; i < 2000 && !now.view.gameOver; i++) {
    now = gameEngine.act(now, throwPitch(WATCHING)).game as Session;
    afterPitch(now.view);
  }
  if (!now.view.gameOver) throw new Error("The game never ended");
  return now;
};

/** The snapshot format lacks individual runs scored and fielding putouts. */
const NOT_KNOWN = ["batters' runs don't add up", "putouts and outs differ"];
const boxOf = ({ game, book }: Running) =>
  problemsIn(game, book).filter((problem) => !NOT_KNOWN.includes(problem));

const GAMES = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => ({ seed, states: statesOf(seed) }));
const EVERY = 23;

describe("resuming from a snapshot save", () => {
  it("preserves the original extra-inning rule for an existing playoff snapshot", () => {
    const old = GAMES[0].states.find((s) => !s.gameOver && s.pitchKey > 0)!;
    const session = reopen(carryOver(old, "season-7:final:7", SEED)!);
    expect(session.running.game.setup.rules.extraInningRunner).toBe(true);
  });

  it("retires a waiting shift without advancing the snapshot or changing its history", () => {
    const original = GAMES[0].states.find((s) => !s.gameOver && s.pitchKey > 0)!;
    const old: State = { ...original, pendingDecision: { kind: "defensive_shift" } };
    const session = reopen(carryOver(old, "decision", SEED)!);
    expect(session.running.game.open).toBeNull();
    expect(session.view).toMatchObject({
      pendingDecision: null,
      defensiveShift: false,
      decisionLog: old.decisionLog,
      pitchKey: old.pitchKey,
      balls: old.balls,
      strikes: old.strikes,
    });
  });

  it("preserves a shift already in effect, even before the first pitch", () => {
    const original = startEngineGame(SEED).view();
    const old = { ...original, defensiveShift: true, defensiveShiftOffered: true };
    const session = reopen(carryOver(old, "already-shifted", SEED)!);
    expect(session.view.defensiveShift).toBe(true);
    expect(session.running.game.now.teams[1].shift).toBe(true);
    expect(session.view.pitchKey).toBe(0);
  });

  it("can dismiss a waiting batting decision without advancing the count", () => {
    const original = GAMES[0].states.find((s) => !s.gameOver && s.pitchKey > 0)!;
    const old: State = { ...original, pendingDecision: { kind: "bunt" } };
    const session = reopen(carryOver(old, "decision", SEED)!);
    expect(session.running.game.open).toMatchObject({ kind: "bunt", seat: { side: old.atBat } });
    const result = gameEngine.act(session, { type: "skip_decision" }).game as Session;
    expect(result.running.game.open).toBeNull();
    expect(result.view.pendingDecision).toBeNull();
    expect(result.view.pitchKey).toBe(old.pitchKey);
  });

  it.each(GAMES)("game $seed, stopped at many points", ({ seed, states }) => {
    const live = states.filter(({ gameOver, pitchKey }) => !gameOver && pitchKey > 0);
    for (let i = seed; i < live.length; i += EVERY) {
      const old = live[i];
      const { view, running } = reopen(carryOver(old, "game", SEED)!);
      const at = `state ${i}`;
      for (const field of [
        ...(["inning", "atBat", "outs", "balls", "strikes", "score", "baseLayout"] as const),
        ...(["baseRunnerIds", "lineupOrder", "batterIndex", "activePitcherIdx"] as const),
        ...(["pitcherPitchCount", "pitcherBattersFaced", "batterPlateAppearances"] as const),
        ...(["playLog", "outLog", "strikeoutLog", "pitcherGameLog", "pitchKey"] as const),
      ])
        expect(view[field], `${at}: ${field}`).toEqual(old[field]);
      for (const side of [0, 1] as const) {
        for (const id of old.substitutedOut[side]) expect(view.substitutedOut[side]).toContain(id);
        const { teams } = running.book;
        expect(teams[side].line.reduce((sum, runs) => sum + runs, 0)).toBe(old.score[side]);
        const { playLog, strikeoutLog, outLog } = old;
        const shown = computeBattingStatsFromLogs(side, playLog, strikeoutLog, outLog);
        const hits = Object.values(shown).reduce((sum, one) => sum + one.hits, 0);
        expect(teams[side].hits, at).toBe(hits);
      }
      expect(checkGameInvariants(view)).toEqual([]);
    }
  });

  it.each(GAMES)(
    "game $seed is played to its end, and its box score adds up",
    ({ seed, states }) => {
      const live = states.filter(({ gameOver, pitchKey }) => !gameOver && pitchKey > 0);
      for (const share of [0.1, 0.5, 0.8, 0.99]) {
        const old = live[Math.floor(live.length * share)];
        const problems: string[] = [];
        const { view, running } = playOut(reopen(carryOver(old, "game", SEED + seed)!), (now) =>
          problems.push(...checkGameInvariants(now).map(({ message }) => message)),
        );
        expect(problems).toEqual([]);
        expect(boxOf(running)).toEqual([]);
        expect(view.playLog.length).toBeGreaterThanOrEqual(old.playLog.length);
        expect(view.officialScore?.winnerId).toBeTruthy();
        expect(view.officialScore?.loserId).toBeTruthy();
        for (const { teamIdx, result } of computePitcherGameStats(
          view.pitcherGameLog,
          view.score,
        )) {
          const line = running.book.teams[teamIdx].pitchers[result.pitcherId];
          expect(line).toMatchObject({ outs: result.outsPitched, r: result.runsAllowed });
        }
      }
    },
  );

  const everyLive = GAMES.flatMap(({ states }) =>
    states.filter(({ gameOver, pitchKey }) => !gameOver && pitchKey > 0),
  );

  it("still knows who started, and lets no reliever stay in like a starter", () => {
    const relieved = everyLive.filter(({ pitcherGameLog }) => pitcherGameLog[1].length > 1);
    expect(relieved.length).toBeGreaterThan(20);
    for (const old of relieved.filter((_, i) => i % 40 === 0)) {
      const { running, view } = reopen(carryOver(old, "game", SEED)!);
      const { setup, now } = running.game;
      const [starter, ...others] = old.pitcherGameLog[1].map(({ pitcherId }) => pitcherId);
      expect(setup.teams[1].startingPitcher).toBe(starter);
      expect(now.teams[1].fielders.P).toBe(others.at(-1));
      expect(now.teams[1].bullpen).not.toContain(others.at(-1));
      expect(now.teams[1].used).toContain(starter);
      expect(view.activePitcherIdx).toEqual(old.activePitcherIdx);
    }
  });

  it("goes on in extra innings with the runner on second, before the first pitch", () => {
    const { baseLayout: _, ...ninth } = everyLive.find(
      ({ inning, outs, balls, strikes }) => inning === 5 && outs + balls + strikes === 0,
    )!;
    const old: State = {
      ...ninth,
      inning: 10,
      atBat: 0,
      score: [2, 2],
      inningRuns: [
        [2, 0, 0, 0, 0, 0, 0, 0, 0],
        [2, 0, 0, 0, 0, 0, 0, 0, 0],
      ],
      baseLayout: [0, 1, 0],
      baseRunnerIds: [null, "A3", null],
    };
    const { running } = reopen(carryOver(old, "game", SEED)!);
    expect(running.game.now.asked).toContain("half:fresh");
    expect(running.book.now.fresh).toBe(true);
    expect(running.game.now.bases[1]?.id).toBe("A3");
    expect(playOut(reopen(carryOver(old, "game", SEED)!)).view.gameOver).toBe(true);
  });

  it("knows who would win and lose", () => {
    for (const { states } of GAMES) {
      const last = states.at(-1)!;
      const [away, home] = last.pitcherGameLog.map((log) =>
        log.map(({ pitcherId, ...line }) => ({ ...line, playerId: pitcherId })),
      );
      const length = last.inningRuns[0].length;
      const lineScore = last.inningRuns.map((runs) =>
        Array.from({ length }, (_, i) => runs[i] ?? 0),
      ) as [number[], number[]];
      const official = findPitchersOfRecord({ lineScore, pitchers: [away, home] });
      const { game } = carryOver(last, "game", SEED)!;
      expect(game.snapshot).toBeNull();
      if (!official) continue;
      const { toWin, toLose } = game.book.now;
      expect({ toWin, toLose }).toEqual({ toWin: official.winnerId, toLose: official.loserId });
    }
  });
});
