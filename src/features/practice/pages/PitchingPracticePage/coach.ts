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

export function advice(pick: Result) {
  const { timing, off, quality, goal: target, aim, spot, hit } = pick;
  if (timing !== undefined && Math.abs(timing) > 90)
    return timing < 0 ? "Early · hold a little longer" : "Late · release sooner";
  if (pick.line && quality < 85 && off) {
    if (Math.abs(off.x) > Math.abs(off.y))
      return off.x > 0 ? "Bend the line more to the left" : "Bend the line more to the right";
    return off.y > 0 ? "Keep the arc lower" : "Lift the arc higher";
  }
  if (hit) return "On target";
  const missed = Math.hypot(aim.x - target.x, aim.y - target.y) > target.radius;
  const from = missed ? aim : spot;
  const dx = target.x - from.x,
    dy = target.y - from.y;
  const direction =
    Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "higher" : "lower";
  return missed
    ? "Aim " + direction
    : "Good aim · pitch finished " +
        (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "left" : "right") : dy > 0 ? "low" : "high");
}
