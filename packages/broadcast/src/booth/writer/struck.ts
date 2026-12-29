import type { DefensivePosition } from "@blipit/scene3d/field/geometry";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { battedBallOf } from "@feat/gameplay/context/playEvents";

import { positionOf } from "./names";

const MPH = 2.23694;

export interface Struck {
  /** Degrees; 0 = center field, positive toward right. */
  angle: number;
  mph: number;
  /** Who got to it first; null for one that nobody fielded. */
  fielder: DefensivePosition | null;
}

/** Where a ball in play went and how hard it was hit, or null when nobody recorded that. */
export const struckBall = (event: PitchEvent): Struck | null => {
  const { recorded, before, battingTeam } = event;
  if (!recorded?.launch || event.outcome !== "in_play") {
    const ball = battedBallOf(event);
    if (!ball) return null;
    return { angle: ball.angle, mph: ball.exitVelocity, fielder: ball.fielder?.position ?? null };
  }
  const first = recorded.steps.find((step) => step.type === "fielded");
  const position = first && positionOf(before, battingTeam === 0 ? 1 : 0, first.by);
  return {
    angle: recorded.launch.spray,
    mph: recorded.launch.speed * MPH,
    fielder: (position as DefensivePosition | undefined) ?? null,
  };
};
