import type { Bag, FielderNow, LivePlay, OutMade, PlayerId, RunnerNow } from "../contract";
import {
  BAG_AT,
  type BatPhysics,
  distance,
  LEG,
  onRunnerBase,
  REACH,
  runnerSpot,
  TICKS,
} from "../physics";

/** Runners still in the play, lead runner first. */
export const running = (play: LivePlay): RunnerNow[] => play.runners.filter((r) => r.done === null);

/**
 * The bag a runner has to reach because the runners behind need theirs, or null.
 * The force goes away when anyone behind is put out.
 */
export const forcedTo = (play: LivePlay, runner: RunnerNow): Bag | null => {
  if (runner.touched > runner.from) return null;
  for (let from = 0; from < runner.from; from++) {
    const behind = play.runners.find((r) => r.from === from);
    if (!behind || behind.done === "out") return null;
  }
  // With the batter not running, nobody is forced.
  if (!play.runners.some((r) => r.from === 0)) return null;
  return (runner.from + 1) as Bag;
};

/** Metres from which a foot on the bag is a step away. */
export const TOUCH = 1.25;
const TAG = 1.25;

/** A visible throw at this base or a defender already there with the ball.
 * Never read the eventual landing point, error or recipient from the path. */
export const contested = (play: LivePlay, bag: Bag): boolean => {
  const ball = play.ball;
  if (ball.mode === "thrown") return ball.to === bag;
  if (ball.mode !== "held") return false;
  const f = play.fielders.find((f) => f.id === ball.by)!;
  return distance([f.x, f.z], BAG_AT[bag]) <= TOUCH + REACH.standing.reach;
};

/** The bag where the throw in the air, left alone, beats a forced runner to somebody there. */
export const forceAhead = (play: LivePlay): Bag | undefined => {
  const { ball, tick } = play;
  if (ball.mode !== "thrown" || ball.wild || typeof ball.to !== "number") return;
  const bag = ball.to;
  const runner = running(play).find((r) => forcedTo(play, r) === bag);
  const left = (ball.path.startTick + (ball.path.arrives ?? 0) - tick) / TICKS;
  if (!runner || left < 0 || (bag * LEG - runner.along) / runner.speed <= left) return;
  const isCovered = play.fielders.some(
    (f) => distance([f.x, f.z], BAG_AT[bag]) <= TOUCH + REACH.standing.reach + f.speed * left,
  );
  return isCovered ? bag : undefined;
};

/** Who the fielder with the ball puts out from where they stand, by the rules. */
export const outsNow = (
  play: LivePlay,
  holder: FielderNow,
  since: number,
  physical = false,
): OutMade[] => {
  const at = [holder.x, holder.z] as const;
  const outs: OutMade[] = [];
  const out = (runner: RunnerNow, how: OutMade["how"], bag: Bag | null) =>
    outs.push({ id: runner.id, how, credit: [], at: bag, tick: play.tick });
  for (const runner of running(play)) {
    const forced = forcedTo(play, runner);
    if (forced && distance(at, BAG_AT[forced]) < TOUCH) out(runner, "force", forced);
    else if (runner.mustReturn && runner.from !== 0 && distance(at, BAG_AT[runner.from]) < TOUCH)
      out(runner, "doubledOff", runner.from);
    else if (
      !(runner.touched && onRunnerBase(runner, runner.touched)) &&
      runner.along > 0.5 &&
      play.tick - since > 4 &&
      distance(at, runnerSpot(runner)) < (physical ? REACH.standing.reach : TAG)
    )
      out(runner, physical && forced ? "force" : "tag", null);
    // One at a time: an out can take a force off the others.
    if (outs.length > 0) break;
  }
  return outs;
};

/**
 * Runners off their bag when a ball is caught have to go back and touch it, even one who has
 * already crossed the plate.
 */
export const caughtFly = (
  play: LivePlay,
  tagged?: readonly PlayerId[],
  physics?: BatPhysics,
): void => {
  play.caught = true;
  for (const runner of play.runners) {
    if (runner.from === 0 || runner.done === "out") continue;
    if (tagged?.includes(runner.id) || onRunnerBase(runner, runner.from, physics)) continue;
    runner.mustReturn = true;
    runner.done = null;
    play.scored = play.scored.filter((s) => s.id !== runner.id);
    play.reached = play.reached.filter((r) => r.id !== runner.id);
  }
};

/** An out that wipes out any run on the same play when it is the third. */
export const cancelsRuns = (play: LivePlay, out: OutMade): boolean =>
  out.how === "force" ||
  out.how === "caught" ||
  out.how === "infieldFly" ||
  out.how === "strikeout" ||
  // The batter-runner never reached first.
  (play.runners.some((r) => r.id === out.id && r.from === 0) &&
    !play.reached.some((r) => r.id === out.id && r.bag === 1));
