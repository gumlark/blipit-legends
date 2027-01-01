import type { BallPath, Call, EventOf, Unheld } from "@blipit/engine";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import type { BattedBallType } from "@feat/gameplay/context/pitchSimulation";
import type { BaseIndex, MoveOrigin, RecordedStep } from "@feat/gameplay/context/playEvents";

/** Everything the engine reported about a completed play. */
export interface Play {
  over: EventOf<"playOver">;
  /** Null for an intentional walk or a throw to a base before delivery. */
  pitch: EventOf<"pitch"> | null;
  call: Call | null;
  deflection?: EventOf<"call">["deflection"];
  /** The batter tried to hold up, and this is what the umpires ruled. */
  check?: EventOf<"call">["check"];
  /** The bat only brushed it, and the catcher held on. */
  tip?: EventOf<"call">["tip"];
  /** The same, but he couldn't hold it. */
  unheld?: EventOf<"call">["unheld"];
  /** What the mitt made of that. */
  glove?: Unheld["glove"];
  /** The catcher went down for it in the dirt. */
  block?: EventOf<"blocked">;
  swing: EventOf<"swing"> | null;
  /** Confirmed by the batter's swing event. A manager's sign alone is private. */
  bunt: boolean;
  /** The manager let him swing at 3-0, if he liked the pitch. */
  greenLight?: boolean;
  /** Base a runner left with the pitch. */
  goingFrom: 0 | 1 | null;
  misplayed: EventOf<"misplayed">[];
  /** Everything that happened while the ball was live. */
  steps: RecordedStep[];
  /** Where a hit ball went until somebody touched it, or would have gone. */
  path: BallPath | null;
}

/** The steps of one kind, in the order in which they happened. */
export const stepsOf = <T extends RecordedStep["type"]>({ steps }: Play, type: T) =>
  steps.filter((step): step is Extract<RecordedStep, { type: T }> => step.type === type);

const MILES_PER_HOUR = 2.23694;
/** The engine's metres a second, as a scoreboard shows them. */
export const milesPerHour = (speed: number): number => Math.round(speed * MILES_PER_HOUR);

/** Metres from home plate to where the outfield grass begins. */
const INFIELD = 46;

/** How a batted ball reads to a fan, from how fast and how steeply it left the bat. */
export const contactOf = ({ over, bunt }: Play): BattedBallType | "bunt" | null => {
  const { launch, landing } = over;
  if (!launch) return null;
  if (bunt) return "bunt";
  if (launch.angle < 10) return launch.speed >= 40 ? "hard_grounder" : "weak_grounder";
  if (launch.angle < 25) return "line_drive";
  const far = landing ? Math.hypot(landing[0], landing[1]) : 0;
  // However high it goes, a ball that reaches the outfield is a fly ball.
  if (far < INFIELD) return "pop_up";
  return far >= 95 ? "deep_fly" : "medium_fly";
};

/** Where a fielder was playing. */
export const positionOf = (before: State, { over }: Play, id: string): string => {
  if (id === over.pitcher) return "P";
  const side = over.batting === 0 ? 1 : 0;
  return before.lineupPositions[side][before.lineupOrder[side].indexOf(id)] ?? "";
};

/** Did a throw of this fielder strike a runner? */
export const hitsRunner = (play: Play, id: string): boolean =>
  stepsOf(play, "struck").some(({ by }) => by === id);

/** What a fielder who is charged with an error did wrong. */
export const mistakeOf = (play: Play, id: string): "drop" | "throw" =>
  play.over.pickoff?.miss ??
  (hitsRunner(play, id) ? "throw" : undefined) ??
  play.misplayed.find(({ by }) => by === id)?.how ??
  "drop";

const IN_THE_AIR = ["pop_up", "line_drive", "medium_fly", "deep_fly"];

/** Was the ball hit where a fielder could take it before it bounced? */
export const wasInAir = (play: Play): boolean => IN_THE_AIR.includes(contactOf(play) ?? "");

/** Did a fielder take the ball out of the air? */
export const wasCaught = ({ over }: Play): boolean =>
  over.ruling.outs.some((out) => out.how === "caught" || out.how === "infieldFly");

/** Where someone stood before the play, or null for a player who wasn't in it. */
export const startOf = (before: State, { over }: Play, id: string): MoveOrigin | null => {
  if (id === over.batter) return "batter";
  const base = before.baseRunnerIds.indexOf(id);
  return base < 0 ? null : (base as BaseIndex);
};

export const battedIn = ({ over }: Play): number =>
  over.ruling.runs.filter((run) => run.battedIn).length;
