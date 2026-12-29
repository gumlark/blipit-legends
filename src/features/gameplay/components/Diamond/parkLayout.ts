import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { WALL, WARNING_TRACK_WIDTH } from "@blipit/scene3d/renderer/ballpark/layout";
import type { FieldPlan } from "@feat/gameplay/context/engine";

// Ground coordinates are already suitable for the top-down view. Home is at
// (0, 0), first to the right and centre up. One unit is one metre on both axes.
const standard = WALL.map(({ x, z }): GroundPoint => [x, z]);

export const parkLayout = (plan?: FieldPlan) => {
  const { wall = standard, warningTrackWidth = WARNING_TRACK_WIDTH } = plan ?? {};
  const x = wall.map(([across]) => across);
  const z = wall.map(([, depth]) => depth);
  const edge = 10;
  const left = Math.min(...x) - edge,
    top = Math.min(...z) - edge;
  const width = Math.max(...x) + edge - left,
    height = Math.max(...z) + edge - top;
  const poles = wall.filter(([side, depth]) => Math.abs(Math.abs(side) + depth) < 1e-6);
  return {
    wall,
    warningTrackWidth,
    leftPole: poles.find(([side]) => side < 0)!,
    rightPole: poles.find(([side]) => side > 0)!,
    viewBox: [left, top, width, height] as const,
  };
};

export type ParkLayout = ReturnType<typeof parkLayout>;
