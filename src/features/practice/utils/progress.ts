import type { Vec3 } from "@blipit/scene3d/field/geometry";

import type { Hitter } from "./picks";
import { type Tally, withoutPending } from "./tally";

/** Where a hit came down. */
export interface Landmark {
  at: Vec3;
  isLongest: boolean;
}

/** What one batter has done in practice, to go on with after a break. */
export interface Progress {
  tally: Tally;
  marks: Landmark[];
  /** The last swings at `level`, true for a ball that was hit well. */
  swings: boolean[];
  level: number;
}

/** Apart from everything about real games. Phones close pages in the background at any time. */
const KEY = "battingProgress";
/** The same day's practice. Tomorrow's starts from nothing. */
const KEPT_FOR_MS = 12 * 60 * 60 * 1000;
/** As many as the grass has cones for, and more swings than any level looks back on. */
const MOST = { marks: 60, swings: 20 } as const;

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const isCountOrNull = (value: unknown): boolean => value === null || isCount(value);

const isTally = (value: Partial<Tally> | undefined): value is Tally =>
  !!value &&
  [value.swings, value.touched, value.homers, value.longest].every(isCount) &&
  (value.last === null ||
    (typeof value.last?.words === "string" &&
      isCountOrNull(value.last.feet) &&
      isCountOrNull(value.last.mph)));

const isLandmark = (value: Partial<Landmark> | null): value is Landmark =>
  Array.isArray(value?.at) && value.at.length === 3 && value.at.every(Number.isFinite);

export const keepProgress = (
  { team, batterId }: Hitter,
  { tally, marks, swings, level }: Progress,
): void => {
  const kept = {
    ...{ teamId: team.id, batterId, at: Date.now(), tally, level },
    ...{ marks: marks.slice(-MOST.marks), swings: swings.slice(-MOST.swings) },
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Practice goes on without it on a full device.
  }
};

/** What this batter did a while ago, or null. */
export const progressOf = ({ team, batterId }: Hitter): Progress | null => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const age = Date.now() - kept?.at;
    if (kept?.teamId !== team.id || kept.batterId !== batterId) return null;
    if (!(age >= 0 && age < KEPT_FOR_MS) || !isTally(kept.tally) || !kept.tally.swings) return null;
    const { tally, marks, swings, level } = kept;
    return {
      tally: withoutPending(tally),
      marks: Array.isArray(marks) ? marks.filter(isLandmark) : [],
      swings: Array.isArray(swings) ? swings.map((good) => good === true) : [],
      level: isCount(level) ? level : 0,
    };
  } catch {
    return null;
  }
};
