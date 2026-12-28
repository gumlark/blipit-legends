import type { Advance, Game, PlayerId, RefusalReason, Side } from "../contract";
import { afterPlay, awardFirst } from "../referee";
import { finishPlay } from "./advance";
import { settle } from "./decide";
import { stealChance } from "./forecast";
import { bringIn, changePitcher, isPitcher } from "./orders";
import { FRESH_HALF, isHeld, manager, ONCE_A_BATTER, unmark } from "./seats";
import { batterId, batting, emit, fielding, startWork } from "./work";

interface Opportunity {
  gameId: string;
  side: Side;
  nextEvent: number;
  pitchNo: number;
  batter: PlayerId;
  pitcher: PlayerId;
  question: string | null;
}

interface Attempt {
  runner: PlayerId;
  to: 2 | 3;
  chance: number;
}

interface Replacement {
  out: PlayerId;
  in: PlayerId;
}

/** A choice offered for this position only. Return it unchanged, including the participants. */
export type ManagerCall = Opportunity &
  (
    | { kind: "bunt" }
    | { kind: "swingAway" }
    | ({ kind: "steal" } & Attempt)
    | ({ kind: "hold" } & Attempt)
    | { kind: "intentionalWalk"; scores: boolean; walkOff: boolean }
    | ({ kind: "substitute" } & Replacement)
    | ({ kind: "changePitcher" } & Replacement)
  );

/** A returning arm can leave when the half is over, even after fewer than three batters. */
export const managerPitcherMinimum = (game: Game, side: Side): number => {
  const { now } = game;
  const team = now.teams[side];
  if (!isPitcher(game, side, team.fielders.P)) return 0;
  if (now.asked.includes(FRESH_HALF) && (team.battersFaced > 0 || team.pitches > 0)) return 0;
  return Math.max(0, 3 - team.battersFaced);
};

const unavailable = (game: Game, side: Side): RefusalReason | null => {
  if (game.phase.at === "final") return "gameOver";
  if (side !== 0 && side !== 1) return "notAnOption";
  if (!isHeld(game, manager(side))) return "seatNotHeld";
  if (game.phase.at !== "between" && game.phase.at !== "set") return "ballIsLive";
  if (game.now.inning === 0 || game.open || game.chosen) return "notAnOption";
  return null;
};

/** Voluntary calls use the same tactics and estimates as prompts, without their suggestion thresholds. */
export const managerCalls = (game: Game, side: Side): ManagerCall[] => {
  if (unavailable(game, side)) return [];
  const { now, setup } = game;
  const team = now.teams[side];
  const { settings } = team;
  const defense = now.teams[fielding(game)];
  const pitcher = defense.fielders.P;
  const batter = batterId(game);
  const here: Opportunity = {
    gameId: setup.gameId,
    side,
    nextEvent: game.nextEvent,
    pitchNo: now.pitchNo,
    batter,
    pitcher,
    question: null,
  };
  const choices: ManagerCall[] = [];
  const replace = (out: PlayerId) => {
    // A two-way starter may stay on as DH after relief, but bringIn would replace both roles.
    const slot = team.batting.indexOf(out);
    if (out === team.fielders.P && setup.teams[side].lineup[slot]?.spot === "DH") return;
    for (const id of team.bench)
      if (!team.used.includes(id)) choices.push({ ...here, kind: "substitute", out, in: id });
  };
  if (side !== batting(game) && managerPitcherMinimum(game, side) === 0) {
    for (const id of team.bullpen)
      if (!team.used.includes(id))
        choices.push({ ...here, kind: "changePitcher", out: pitcher, in: id });
  }
  // Someone just hit for the pitcher. Wait for the actual arm before offering a race or a walk.
  if (!isPitcher(game, fielding(game), pitcher) && defense.bullpen.length) return choices;
  if (side === batting(game)) {
    if (now.order === "bunt") choices.push({ ...here, kind: "swingAway" });
    else if (settings.bunt && !now.going && now.strikes < 2)
      choices.push({ ...here, kind: "bunt" });
    for (const to of [2, 3] as const) {
      const runner = now.bases[to - 2]?.id;
      if (!runner || now.bases[to - 1]) continue;
      if (now.going === runner)
        choices.push({ ...here, kind: "hold", runner, to, chance: stealChance(game, runner) });
      else if (settings.steal && !now.going && now.order !== "bunt")
        choices.push({ ...here, kind: "steal", runner, to, chance: stealChance(game, runner) });
    }
    if (settings.pinchHitter) replace(batter);
    for (const runner of now.bases) if (runner) replace(runner.id);
  } else {
    if (settings.intentionalWalk) {
      const { runs } = awardFirst(now, batter, pitcher, "intentionalWalk");
      const score: [number, number] = [...now.score];
      score[now.batting] += runs.length;
      choices.push({
        ...here,
        kind: "intentionalWalk",
        scores: runs.length > 0,
        walkOff: runs.length > 0 && afterPlay({ ...now, score }, setup.rules) === "gameOver",
      });
    }
    for (const id of Object.values(team.fielders)) if (id !== pitcher) replace(id);
  }
  return choices;
};

/** Use the freshly offered choice, never an untrusted order or an earlier view of the lineup. */
export const applyManagerCall = (game: Game, call: ManagerCall): Advance => {
  const work = startWork(game);
  const refuse = (reason: RefusalReason): Advance => {
    emit(work, { type: "refused", order: null, reason });
    return work;
  };
  if (!call) return refuse("notAnOption");
  const blocked = unavailable(game, call.side);
  if (blocked) return refuse(blocked);
  const choice = managerCalls(game, call.side).find(
    (item) =>
      item.kind === call.kind &&
      Object.entries(item).every(([key, value]) => Reflect.get(call, key) === value),
  );
  if (!choice) return refuse("notAnOption");
  const { now } = work.game;
  const { side, batter } = choice;
  switch (choice.kind) {
    case "substitute":
    case "changePitcher": {
      const reason =
        choice.kind === "substitute"
          ? bringIn(work, side, choice.out, choice.in, "person")
          : changePitcher(work, side, choice.in, "person");
      if (reason) return refuse(reason);
      if (choice.out !== batter) return work;
      break;
    }
    case "intentionalWalk":
      // A plate appearance counts even if the next pitch wasn't set yet.
      unmark(work.game, FRESH_HALF);
      settle(work, "intentionalWalk", side, "walk", { batter }, "person");
      finishPlay(work);
      return work;
    case "steal":
    case "hold":
      settle(work, "steal", side, choice.kind === "steal" ? "go" : "hold", choice, "person");
      if (choice.kind === "hold") now.going = null;
      break;
    case "bunt":
    case "swingAway":
      settle(work, "bunt", side, choice.kind, { batter }, "person");
      if (choice.kind === "swingAway") now.order = null;
      break;
  }
  if (!now.asked.includes(ONCE_A_BATTER)) now.asked.push(ONCE_A_BATTER);
  return work;
};
