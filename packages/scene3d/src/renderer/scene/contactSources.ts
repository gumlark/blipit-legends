import { type Object3D, Vector3 } from "three";

import { BALL_RADIUS } from "../../field/geometry";
import { ANKLE_HEIGHT, BALL_HEIGHT } from "../../motion/skeleton";
import type { BoneName } from "../../motion/types";

/** World-space underside at each end of the footprint. Read synchronously. */
export type Span = (a: Vector3, b: Vector3, width: number, dark?: number) => void;
/** The shadow of a round thing, however high it is. `far` is 0 at its true size and 1 for a speck. */
export type Cast = (underside: Vector3, radius: number, far: number) => void;
export const contactSources = new WeakMap<Object3D, (span: Span, cast: Cast) => void>();

// Reused across actors. Only the park's frame pass calls these functions.
const a = new Vector3();
const b = new Vector3();

/** Drawn this many times larger than life, the ball is too far away for the shape of its shadow. */
const FAR_BALL = 1.5;

export const shadowBall = (mesh: Object3D) => {
  contactSources.set(mesh, (span, cast) => {
    // Growth in a wide shot affects the radius. Spin never moves the underside.
    const radius = BALL_RADIUS * mesh.scale.x;
    a.setFromMatrixPosition(mesh.matrixWorld).y -= radius;
    // Hardly any light gets in under a ball, from any side.
    span(a, a, radius * 2.1, 0.6);
    // One dot of the shadow map is often larger than the ball, so it isn't in there.
    cast(a, radius, Math.min(1, (mesh.scale.x - 1) / (FAR_BALL - 1)));
  });
};

/** BAT_PROFILE runs up local Y, from the knob through the lower hand.
 * The sketch model instead centres on the shaft. */
const batShadow = (bat: Object3D, span: Span, shift = 0) => {
  a.set(0, -0.065 + shift, 0).applyMatrix4(bat.matrixWorld);
  b.set(0, 0.74 + shift, 0).applyMatrix4(bat.matrixWorld);
  const scale = bat.matrixWorld.getMaxScaleOnAxis();
  a.y -= 0.023 * scale;
  b.y -= 0.033 * scale;
  span(a, b, 0.069 * scale);
};

export const shadowBat = (mesh: Object3D) => {
  contactSources.set(mesh, (span) => batShadow(mesh, span));
};

/** Whoever may stand in the light of a ball, by the root of their model. */
export const bodies = new WeakMap<Object3D, Pick<Player, "joint">>();

interface Player {
  joint(name: BoneName, out: Vector3): Vector3;
  bat?(): Object3D | null;
  glove?: "l" | "r";
  sketch?: boolean;
}

const sides = ["l", "r"] as const;

/** Footprints follow the posed joints rather than the actor's travel path.
 * In a dive or slide the hips may be four metres from that path. */
export const shadowPlayer = (root: Object3D, player: Player) => {
  const { joint } = player;
  bodies.set(root, player);
  contactSources.set(root, (span) => {
    const scale = root.scale.x;
    for (const side of sides) {
      joint(`foot_${side}`, a).y -= ANKLE_HEIGHT * scale;
      joint(`ball_${side}`, b).y -= BALL_HEIGHT * scale;
      span(a, b, 0.125 * scale);

      joint(`calf_${side}`, a).y -= 0.077 * scale;
      span(a, a, 0.15 * scale);
      const gloved = player.glove === side;
      joint(`fingers_${side}`, a).y -= (gloved ? 0.086 : 0.045) * scale;
      span(a, a, (gloved ? 0.16 : 0.09) * scale);
    }
    joint("thigh_l", a).y -= 0.115 * scale;
    joint("thigh_r", b).y -= 0.115 * scale;
    span(a, b, 0.23 * scale);
    joint("spine_03", a).y -= 0.14 * scale;
    span(a, a, 0.27 * scale);
    const bat = player.bat?.();
    if (bat?.visible) batShadow(bat, span, player.sketch ? -0.4 : 0);
  });
};
