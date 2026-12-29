import { hookBrain, pickReliever } from "../brains";
import type { Game, Player, PlayerId, Side, Situation } from "../contract";
import { playerOf } from "../people";
import { isPitcher } from "./orders";
import { fielding } from "./work";

/** What can be told about a team's bullpen without playing on. */
export interface Bullpen {
  /** Who can still come in. */
  arms: PlayerId[];
  /** Whom the computer would bring in as things stand, one for each kind of hitter ahead. */
  next: PlayerId[];
  /** The computer may well change pitchers within about an inning. */
  soon: boolean;
}

/** About an inning's worth of pitches. */
const AHEAD = 15;

/** The start of the next inning that this team is in the field for. */
const nextInField = (game: Game, side: Side): Situation => {
  const { now } = game;
  const isThisInning = fielding(game) !== side && side === 0;
  const inning = now.inning + (isThisInning ? 0 : 1);
  return { ...now, inning, outs: 0, bases: [null, null, null] };
};

const worn = (now: Situation, side: Side): Situation => {
  const teams: Situation["teams"] = [...now.teams];
  teams[side] = { ...teams[side], pitches: teams[side].pitches + AHEAD };
  return { ...now, teams };
};

/** Hitters who bat from the same side are all the same to a manager who picks a reliever. */
const kindsOfHitter = ({ setup, now }: Game, side: Side): Player[] => {
  const kinds = new Map<string, Player>();
  for (const id of now.teams[side].batting) {
    const hitter = playerOf(setup, side, id);
    if (!kinds.has(hitter.bats)) kinds.set(hitter.bats, hitter);
  }
  return [...kinds.values()];
};

/**
 * Who is likely to pitch next, for whoever shows a bullpen warming up. It asks the same manager who
 * decides during the game, and changes nothing.
 */
export const readBullpen = (game: Game, side: Side): Bullpen => {
  const { setup, now } = game;
  const arms = [...now.teams[side].bullpen];
  if (!arms.length || game.phase.at === "final") return { arms, next: [], soon: false };
  const { innings } = setup.rules;
  const { startingPitcher } = setup.teams[side];
  const players = arms.map((id) => playerOf(setup, side, id));
  const pitcher = playerOf(setup, side, now.teams[side].fielders.P);
  // Somebody batted for the pitcher, so a reliever has to come in.
  const isMoundEmpty = !isPitcher(game, side, pitcher.id);
  const role = { starter: pitcher.id === startingPitcher, innings };
  const hitters = kindsOfHitter(game, side === 0 ? 1 : 0);
  const later = nextInField(game, side);
  const spots = fielding(game) === side ? [now, later] : [later];
  const called = spots.flatMap((spot) =>
    hitters.map((hitter) => hookBrain(worn(spot, side), side, pitcher, players, hitter, role)),
  );
  const wantsChange = called.some((id) => id !== null);
  const next =
    wantsChange && !isMoundEmpty
      ? called
      : hitters.map((hitter) => pickReliever(spots[0]!, side, players, hitter, innings));
  return {
    arms,
    next: [...new Set(next)].filter((id) => id !== null),
    soon: wantsChange || isMoundEmpty,
  };
};
