import type { Bag, Game, Pickoff, PickoffRace, Player, Ruling } from "../contract";
import { clamp } from "../math";
import { armSpeed, playerOf, releaseTime, runSpeed } from "../people";
import {
  BAG_AT,
  ballAt,
  type BatPhysics,
  distance,
  LEG,
  pickoffRace,
  quicknessOf,
  runnerTime,
  throwTime,
  TICKS,
} from "../physics";
import { balkAward, disengagement, onlyCount } from "../referee";
import { runningOf } from "./play";
import { batting, dice, emit, fielding, go, pitcherNow, type Work } from "./work";

const COVER = { 1: "1B", 2: "2B", 3: "3B" } as const;
const PRIMARY = { 1: 3, 2: 3.65, 3: 2.4 } as const;

// After a miss the returning runner must get up and cover a full base.
// Take the open bag only with room to beat recovery and a relay.
const advanceOnMiss = (game: Game, race: PickoffRace, next: Bag, runner: Player) => {
  if (race.recoveryTick === undefined || !race.recoveredBy) return undefined;
  const side = fielding(game);
  const fielder = playerOf(game.setup, side, game.now.teams[side].fielders[race.recoveredBy]);
  const ball = ballAt(race.loose ?? race.path, race.recoveryTick);
  const relay =
    releaseTime(race.recoveredBy) +
    throwTime(distance([ball.x, ball.z], BAG_AT[next]), armSpeed(fielder, race.recoveredBy));
  const start = Math.max(race.catchTick, race.returnTick);
  const arrival =
    start +
    TICKS *
      ((race.dive ? 0.85 : 0.35) + runnerTime(LEG, 0, runSpeed(runner), quicknessOf(runner.body)));
  return arrival + 0.15 * TICKS < race.recoveryTick + TICKS * relay ? arrival : undefined;
};

const rule = ({ now }: Game, move: Pickoff): Ruling => {
  if (move.result === "excessDisengagement") return balkAward(now);
  const ruling = onlyCount(now, now.balls, now.strikes);
  if (move.result === "return") return ruling;
  const { base, runner, pitcher, receiver } = move;
  ruling.bases = [...now.bases];
  ruling.bases[base - 1] = null;
  if (move.result === "out") {
    // OBR 9.07(h). The runner went directly back. A steal sign alone
    // does not establish a move toward the next base.
    ruling.outs.push({
      id: runner,
      how: "tag",
      credit: [pitcher, receiver],
      at: base,
      tick: Math.ceil(move.tagTick!),
    });
  } else {
    const on = now.bases[base - 1]!;
    if (base === 3)
      ruling.runs.push({ id: runner, pitcher: on.pitcher, earned: false, battedIn: false });
    // OBR 9.16(d). A later hit may have scored this runner without the extra base.
    else ruling.bases[base] = on;
  }
  return ruling;
};

/** Before delivery, watch the lead runner. The defense sees the lead,
 * never a private sign, the return time or the accuracy of a future throw. */
export const tryPickoff = (work: Work, physics?: BatPhysics): boolean => {
  const { game } = work;
  const { now, setup } = game;
  const base = now.bases[2] ? 3 : now.bases[1] ? 2 : 1;
  const on = now.bases[base - 1];
  if (!on) return false;
  const runner = playerOf(setup, batting(game), on.id);
  const pitcher = pitcherNow(game);
  const used = now.disengagements ?? 0;
  const roll = dice(game);
  const key = [pitcher.id, runner.id, base, used] as const;
  const speed = runSpeed(runner);
  const extra =
    runningOf(game).lead + 0.12 * (speed - 8.23) + 0.27 * roll.normal("primaryLead", ...key);
  const lead = PRIMARY[base] + clamp(extra, -0.7, 1.1);
  // With no free throw left, risk a balk only on an exceptional lead.
  const pressure = base === 1 ? 0.075 : base === 2 ? 0.032 : 0.009;
  if (
    used >= 2
      ? extra < 0.85
      : roll.chance("lookBack", ...key) >= pressure * clamp(1 + extra * 2, 0.1, 3)
  )
    return false;

  const def = fielding(game);
  const receiver = playerOf(setup, def, now.teams[def].fielders[COVER[base]]);
  const race = pickoffRace({
    base,
    lead,
    pitcher,
    receiver,
    runner,
    weather: setup.weather,
    physics,
    dice: {
      normal: (...draw) => roll.normal(...draw, ...key),
      chance: (...draw) => roll.chance(...draw, ...key),
    },
  });
  const advanceTick = advanceOnMiss(game, race, (base + 1) as Bag, runner);
  const result =
    race.tagTick !== null && race.tagTick < race.returnTick
      ? "out"
      : advanceTick !== undefined
        ? "advance"
        : "return";
  const penalty = disengagement(used, result);
  const pickoff: Pickoff = {
    ...race,
    ...(advanceTick !== undefined && { advanceTick }),
    base,
    lead,
    pitcher: pitcher.id,
    receiver: receiver.id,
    runner: on.id,
    attempt: used + 1,
    result: penalty === "legal" ? result : penalty,
  };
  emit(work, { type: "pickoff", pickoff });
  go(work, { at: "dead", pitch: null, play: null, ruling: rule(game, pickoff), pickoff });
  return true;
};
