import type { State } from "./gameStateTypes";

interface InvariantViolation {
  message: string;
}

/**
 * Checks for impossible game-state invariants.
 * Returns an array of violation descriptions (empty array = all good).
 * Pure function — no side effects, safe to call in tests.
 */
export const checkGameInvariants = (state: State): InvariantViolation[] => {
  const violations: InvariantViolation[] = [];

  // Batter index must be 0–8 for both teams.
  for (let t = 0; t < 2; t++) {
    const idx = state.batterIndex[t as 0 | 1];
    if (idx < 0 || idx > 8) {
      violations.push({ message: `Team ${t} batterIndex out of bounds: ${idx}` });
    }
  }

  // atBat must be 0 (away batting) or 1 (home batting).
  if (state.atBat !== 0 && state.atBat !== 1) {
    violations.push({ message: `atBat out of range: ${state.atBat}` });
  }

  // Count fields must be within valid game ranges.
  if (state.outs < 0 || state.outs > 2) {
    violations.push({ message: `outs out of range: ${state.outs}` });
  }
  if (state.strikes < 0 || state.strikes > 2) {
    violations.push({ message: `strikes out of range: ${state.strikes}` });
  }
  if (state.balls < 0 || state.balls > 3) {
    violations.push({ message: `balls out of range: ${state.balls}` });
  }

  // Scores must be non-negative.
  if (state.score[0] < 0 || state.score[1] < 0) {
    violations.push({ message: `negative score: [${state.score[0]}, ${state.score[1]}]` });
  }

  // inningRuns sum must match the scoreboard for each team.
  for (let t = 0; t < 2; t++) {
    const inningSum = (state.inningRuns[t as 0 | 1] ?? []).reduce((acc, r) => acc + (r ?? 0), 0);
    if (inningSum !== state.score[t as 0 | 1]) {
      violations.push({
        message: `Team ${t} score mismatch: score=${state.score[t as 0 | 1]} inningRuns.sum=${inningSum}`,
      });
    }
  }

  return violations;
};
