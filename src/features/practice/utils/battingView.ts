import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";

/** Which side of the plate the hitter stands on; a right-handed one on the lower side of x. */
export const standsOf = ({ actors }: PlayScript): 1 | -1 => {
  const batter = actors.find(({ role }) => role === "batter");
  return batter && sampleRoot(batter, 0).at[0] < 0 ? -1 : 1;
};

/** Behind the plate and a little to the open side of the hitter, who stays in the picture. */
export const battingView = (shape: number, stands: 1 | -1): CameraView => {
  if (shape < 0.8)
    return { at: [0.25 * stands, 1.7, 5], to: [0.2 * stands, 1.15, -3], fov: 44, shift: 0.06 };
  return { at: [0, 1.5, 3.1], to: [0, 0.95, -3], fov: shape > 1.9 ? 31 : 33 };
};

/** Degrees of the picture while the camera flies. */
const CHASES = 42;

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** A ball nearer than this would swing the camera round. */
const NEAREST = 9;
/** Metres that the camera flies behind the ball and above it. */
const BEHIND = 16;
const ABOVE = 4;
/** How fast it gets there and how fast it turns, in shares of what is left in a second. */
const FLIES = 3.5;
const TURNS = 9;

/** Flies after a ball that was hit, the way it goes. */
export const lookAfter = (
  view: CameraView,
  { ball, seconds }: { ball: Vec3; seconds: number },
): CameraView => {
  const [x, y, z] = ball;
  const away = Math.hypot(x, z);
  if (away < NEAREST) return view;
  const back = (away - BEHIND) / away;
  const at: Vec3 = [x * back, y * 0.8 + ABOVE, z * back];
  const share = (speed: number) => 1 - Math.exp(-speed * seconds);
  return {
    at: mix(view.at, at, share(FLIES)),
    to: mix(view.to, ball, share(TURNS)),
    fov: view.fov + (CHASES - view.fov) * share(FLIES),
    shift: (view.shift ?? 0) * (1 - share(FLIES)),
  };
};
