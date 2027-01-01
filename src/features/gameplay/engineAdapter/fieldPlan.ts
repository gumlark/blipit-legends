import { type Ballpark, boundaryAt, fenceDistance, validPark } from "@blipit/engine";
import type { FieldPlan } from "@feat/gameplay/context/engine";

type Point = readonly [number, number];
const plans = new WeakMap<Ballpark, FieldPlan>();

// Use the engine's own rail on both sides, including where a short porch moves
// the foul wall. Only custom parks need sampling, once per immutable setup.
const traceWall = (park: Ballpark): Point[] => {
  const fair = new Set(Array.from({ length: 91 }, (_, i) => i - 45));
  for (const [angle] of park.fence!) fair.add(angle);
  const angles = [...fair].sort((a, b) => a - b);
  for (let degrees = 46; degrees < 315; degrees++) angles.push(degrees);
  return angles.map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const x = Math.sin(angle),
      z = -Math.cos(angle);
    const at = (distance: number): Point => [x * distance, z * distance];
    if (degrees <= 45) return at(fenceDistance(degrees, park));
    let inside = 0;
    let outside = fenceDistance(x < 0 ? -45 : 45, park);
    for (let i = 0; i < 16; i++) {
      const mid = (inside + outside) / 2;
      if (boundaryAt(at(mid), park).room > 0) inside = mid;
      else outside = mid;
    }
    return at(inside);
  });
};

export const fieldPlan = (park?: Ballpark): FieldPlan | undefined => {
  if (!park || (!park.fence && park.warningTrackWidth === undefined)) return;
  const cached = plans.get(park);
  if (cached) return cached;
  if (!validPark(park)) return;
  const plan = {
    wall: park.fence && traceWall(park),
    warningTrackWidth: park.warningTrackWidth,
  };
  plans.set(park, plan);
  return plan;
};
