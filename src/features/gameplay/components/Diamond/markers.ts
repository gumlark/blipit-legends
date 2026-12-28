import type { Track } from "@blipit/engine";
import {
  bagInset,
  BASES,
  type DefensivePosition,
  type GroundPoint,
  HOME,
} from "@blipit/scene3d/field/geometry";

export const bags = BASES.map(([x, z], i): GroundPoint => [x + bagInset(i + 1), z]);

// The engine records the nine fielders in position order, then the runners,
// then the ball. Convert centimetres to metres on the same tick as the ball.
export const playersAt = (track: Track | null | undefined, tick: number | null) => {
  if (!track || tick === null || tick < track.from || track.every <= 0) return;
  const sample = Math.min((tick - track.from) / track.every, track.rows.length - 1);
  const i = Math.floor(sample);
  const a = track.rows[i],
    b = track.rows[i + 1] ?? a;
  if (!a || !b || a.length !== track.who.length * 2 + 3 || b.length !== a.length) return;
  const coordinate = (n: number) => (a[n] + (b[n] - a[n]) * (sample - i)) / 100;
  return track.who.map((id, index) => ({
    id,
    at: [coordinate(index * 2), coordinate(index * 2 + 1)] as GroundPoint,
  }));
};

export type Role = DefensivePosition | "batter" | "runner";

const bases = [HOME, ...bags];

// Markers are wider than a shoe. Keep an actual contact point on the bag,
// then bias each nearby symbol toward its own side. Ease back to the true
// position over the approach, so a runner never snaps to a fixed slot.
export const markerSpot = (at: GroundPoint, role: Role, homeSide: number): GroundPoint => {
  const [x, z] = at;
  for (const [bx, bz] of bases) {
    const weight = 1 - Math.hypot(x - bx, z - bz) / 10;
    if (weight <= 0) continue;
    const offset = (dx: number, dz: number): GroundPoint => [x + dx * weight, z + dz * weight];
    if (role === "batter") return offset(8 * homeSide, 0);
    if (role === "runner") {
      // Both the approach and the lead are on the infield side. An outward
      // offset would put the runner behind the bag halfway through the lead.
      if (bz === 0) return offset(2 * homeSide, -8.5);
      return bx === 0 ? offset(0, 9) : offset(-8.5 * Math.sign(bx), 0);
    }
    if (role === "C") return offset(0, 8);
    if (role === "P" && bx) return offset(bx > 0 ? 8 : -8, -1);
    if (role === "SS" || role === "2B") return offset(role === "SS" ? -8 : 8, -3);
    return offset(0, -8);
  }
  return at;
};
