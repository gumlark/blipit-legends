import { type BatPhysics, practiceStroke } from "@blipit/engine";
import { loadPracticeMotion } from "@blipit/scene3d/motion";

/** Opt-in only. Build the moving bat from the very same poses the batter will use. */
export const loadDrill = async (): Promise<NonNullable<BatPhysics["measuredBat"]>> =>
  practiceStroke(await loadPracticeMotion());
