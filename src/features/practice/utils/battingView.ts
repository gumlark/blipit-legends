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

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

const NEAREST = 12;
/** Looks after a ball that was hit, by `share` of the way from where it looked before. */
export const lookAfter = (
  view: CameraView,
  { ball, share }: { ball: Vec3; share: number },
): CameraView => {
  const { at } = view;
  const away = Math.hypot(ball[0] - at[0], ball[1] - at[1], ball[2] - at[2]);
  // A ball right in front of the camera would swing it round.
  if (away < NEAREST) return view;
  return { ...view, to: mix(view.to, ball, share) };
};
