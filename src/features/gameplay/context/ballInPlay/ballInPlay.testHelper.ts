/** Balls in play against nine average fielders, for the tests of the ball-in-play model. */
import { AVERAGE_FIELDING } from "@shared/utils/fielding";

import type { BattedBallType } from "../pitchSimulation";
import type { DefenderInput, Fielder } from "./defense";
import { setDefense } from "./defense";
import type { BallInPlayInput } from "./resolveBallInPlay";
import { NEUTRAL_WEATHER } from "./weather";

export const situation = {
  batterSide: "R",
  shift: false,
  outs: 0,
  runnerOnFirst: false,
  runnerOnSecond: false,
} as const;

export const LINEUP_POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

export const makeDefense = ({ fielding = AVERAGE_FIELDING, speedMod = 0 } = {}): Fielder[] =>
  setDefense({
    ...situation,
    lineup: LINEUP_POSITIONS.map(
      (position): DefenderInput => ({ playerId: `f-${position}`, position, speedMod, fielding }),
    ),
    pitcher: { playerId: "f-P", position: "P", speedMod, fielding },
  });

export const makeInput = (overrides: Partial<BallInPlayInput> = {}): BallInPlayInput => ({
  contact: "line_drive",
  batter: { id: "batter", from: 0, sprint: 27 },
  batterSide: "R",
  batterPowerMod: 0,
  pitcherVelocityMod: 0,
  strategy: "balanced",
  outs: 0,
  runners: [],
  defense: makeDefense(),
  weather: NEUTRAL_WEATHER,
  playSeed: 1,
  ...overrides,
});

export const CONTACTS: BattedBallType[] = [
  "pop_up",
  "weak_grounder",
  "hard_grounder",
  "line_drive",
  "medium_fly",
  "deep_fly",
];
