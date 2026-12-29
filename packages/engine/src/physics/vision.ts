import type { BallPath, FielderNow, Hand, PitchFlight, Triple } from "../contract";
import { clamp, cos, keep, radians } from "../math";
import { ballAt, TICKS } from "./ball";
import { RADIUS } from "./impact";

// A bounded visibility model, not a prediction of how bright the sun is.
// See docs/realism-conditions.md for the laboratory angles and assumptions.
const EDGE = cos(radians(18));
const CORE = cos(radians(12));

export function glare(sun: Triple, dx: number, dy: number, dz: number): number {
  const [x, y, z] = sun;
  if (!(y > 0)) return 0;
  const d = Math.sqrt((x * x + y * y + z * z) * (dx * dx + dy * dy + dz * dz));
  if (!(d > 0)) return 0;
  const cosine = (dx * x + dy * y + dz * z) / d;
  return clamp((cosine - EDGE) / (CORE - EDGE), 0, 1);
}

/** If the ball comes out of the sun, rely more on the first read of the pitch.
 * This can affect aim, never the umpire's zone or the physical release. */
export function readRelease(flight: PitchFlight, sun: Triple, bats: Hand, heightCm = 183): void {
  if (!flight.release || !flight.tracked) return;
  const [x, y, z] = flight.release;
  const eyeX = bats === "R" ? -0.95 : 0.95;
  const lost = glare(sun, x - eyeX, y - (heightCm / 100 - 0.12), z + 0.2);
  if (!lost) return;
  const update = (n: "x" | "y") =>
    keep(flight.tracked![n] + (flight.seen[n] - flight.tracked![n]) * lost, 4);
  flight.tracked = { x: update("x"), y: update("y") };
}

/** Only the last part of an airborne approach matters here. Reconstruct the
 * moving observer over a short interval and limit lost precision to one ball.
 * No fresh random draw and no change to the ball or the fielder's speed. */
export function gloveMargin(
  path: BallPath,
  tick: number,
  f: Pick<FielderNow, "x" | "z" | "vx" | "vz">,
  sun: Triple,
  heightCm = 183,
): number {
  const since = tick - path.startTick;
  if (since <= 0 || since >= path.lands) return 0;
  let total = 0;
  for (const back of [5, 10]) {
    if (back > since) continue;
    const ball = ballAt(path, tick - back);
    const dx = ball.x - (f.x - (f.vx * back) / TICKS);
    const dz = ball.z - (f.z - (f.vz * back) / TICKS);
    const dy = ball.height + RADIUS - (heightCm / 100 - 0.12);
    if (dy > 0) total += glare(sun, dx, dy, dz);
  }
  return RADIUS * total;
}
