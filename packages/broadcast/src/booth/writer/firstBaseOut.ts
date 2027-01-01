import type { RecordedStep } from "@feat/gameplay/context/playEvents";

/** A deflection can earn an assist without a throw. Stop at the force, before
 * any throw behind a different runner. */
export const firstBaseOut = (batter: string, steps: readonly RecordedStep[]) => {
  let delivery: "knees" | "threw" | undefined;
  for (const step of steps) {
    if (step.type === "threw" && step.to === 1) delivery = step.fromKnees ? "knees" : "threw";
    if (step.type !== "out" || step.out.id !== batter) continue;
    const { how, at, credit } = step.out;
    if (how !== "force" || at !== 1 || !credit.length) return;
    return credit.length === 1 ? "carried" : (delivery ?? "carried");
  }
  return undefined;
};
