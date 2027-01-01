import type { RecordedStep } from "@feat/gameplay/context/playEvents";

/** Use the fielders credited through the force. A later throw to hold a runner
 * has no bearing on how the batter was retired. */
export const firstBaseOut = (batter: string, steps: readonly RecordedStep[]) => {
  let fromKnees = false;
  for (const step of steps) {
    if (step.type === "threw" && step.to === 1) fromKnees = !!step.fromKnees;
    if (step.type !== "out" || step.out.id !== batter) continue;
    const { how, at, credit } = step.out;
    if (how !== "force" || at !== 1 || !credit.length) return;
    if (credit.length === 1) return "carried";
    return fromKnees ? "knees" : "threw";
  }
  return undefined;
};
