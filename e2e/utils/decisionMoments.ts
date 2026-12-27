/** What the engine asks a manager about. */
export type Question =
  | "3-0 count"
  | "0-2 count"
  | "bunt"
  | "intentional walk"
  | "pinch hitter"
  | "shift"
  | "steal";

export interface DecisionMoment {
  /** Changes to the saved game in `pending-decision-pinch-hitter.json`. */
  state?: Record<string, unknown>;
  /** Who has to be managed, when that isn't the away team, which is at bat. */
  managedTeam?: 1;
  /** What the manager wants to be asked about, where that differs from the defaults. */
  decisionValues?: Record<string, unknown>;
}

export const runnerOn = (base: 0 | 1 | 2) => ({
  baseLayout: [0, 1, 2].map((index) => (index === base ? 1 : 0)),
  baseRunnerIds: [0, 1, 2].map((index) => (index === base ? "vis_b0" : null)),
});

/**
 * Manager questions depend on the situation at resumption. A pending question from a
 * snapshot save is recalculated. With a runner on second and one out in the seventh,
 * the fixture prompts for a pinch hitter.
 */
export const ASKED_WHEN: Record<Question, DecisionMoment> = {
  "3-0 count": { state: { balls: 3 } },
  "0-2 count": { state: { strikes: 2 } },
  bunt: { state: { outs: 0 }, decisionValues: { pinchHitterEnabled: false } },
  "intentional walk": { state: { outs: 2 }, managedTeam: 1 },
  "pinch hitter": {},
  shift: { managedTeam: 1, decisionValues: { defensiveShiftEnabled: true } },
  steal: { state: runnerOn(0) },
};
