import { goal } from "../../utils/drawPitch";
import type { Result } from "./Bullpen";

export const drills = [
  "Free pitching",
  "Four corners",
  "Low and away",
  "Climb the ladder",
] as const;
export type Drill = (typeof drills)[number];

export function targetFor({
  drill,
  hits,
  turn,
  left,
}: {
  drill: Drill;
  hits: number;
  turn: number;
  left: boolean;
}) {
  const { radius } = goal(hits);
  switch (drill) {
    case "Free pitching":
      return goal(hits);
    case "Low and away":
      return { x: left ? 0.56 : -0.56, y: -0.56, radius: Math.min(0.44, radius) };
    case "Four corners":
      return { ...goal(1 + (turn % 4)), radius: Math.min(0.48, radius) };
    case "Climb the ladder":
      return { x: 0, y: -0.6 + turn * 0.3, radius: Math.min(0.4, radius) };
  }
}

/** The same target for every stage, even after a hit moves the next ring. */
export function inside(point: Result["spot"], target: Result["goal"]) {
  return Math.hypot(point.x - target.x, point.y - target.y) <= target.radius;
}

export function advice(pick: Result) {
  const { aim, requested, command, spot, goal, hit } = pick;
  if (hit) return "Target hit";
  const dx = spot.x - goal.x;
  const dy = spot.y - goal.y;
  const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "high" : "low";
  const finish = "Pitch finished " + side;
  if (!inside(aim, goal)) return finish + " · " + correction(pick);
  if (!inside(requested, goal)) {
    const cause = pick.timing === undefined ? "Shape" : "Timing";
    return finish + " · " + cause + " shifted your aim outside";
  }
  return finish + (inside(command, goal) ? " · Movement at the plate" : " · Pitcher variation");
}

export function correction(pick: Result) {
  const { timing, off, quality, goal: target, aim } = pick;
  if (!inside(aim, target)) {
    const dx = target.x - aim.x;
    const dy = target.y - aim.y;
    return Math.abs(dx) > Math.abs(dy)
      ? dx > 0
        ? "Aim right"
        : "Aim left"
      : dy > 0
        ? "Aim higher"
        : "Aim lower";
  }
  if (timing !== undefined && Math.abs(timing) > 90)
    return timing < 0 ? "Early · hold a little longer" : "Late · release sooner";
  if (pick.line && quality < 85 && off) {
    if (Math.abs(off.x) > Math.abs(off.y))
      return off.x > 0 ? "Bend the line more to the left" : "Bend the line more to the right";
    return off.y > 0 ? "Keep the arc lower" : "Lift the arc higher";
  }
  return "";
}
