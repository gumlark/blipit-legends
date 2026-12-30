import type { BufferGeometry, MeshStandardMaterial, PerspectiveCamera, Scene } from "three";
import { Mesh, Vector3 } from "three";

import type { Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { type Surface, surfaceAt } from "../../field/playingSurface";
import { lerp } from "../../motion/vec";
import type { BallHold } from "../../timeline/ballHold";
import { soilOf } from "../../timeline/ballSoil";
import type { BallTurn } from "../../timeline/ballTurn";
import type { BallSegment } from "../../timeline/types";
import { distanceToWall } from "../ballpark/layout";
import { lightRound } from "../ballShade";
import { movesByItself } from "../finish/moving";
import type { Smear, Surroundings } from "./baseball";
import { baseballMaterial, baseballShape } from "./baseball";
import { shadowBall } from "./contactSources";

/** Smallest share of the picture's height the ball may shrink to, so a phone can follow it. */
const MIN_SCREEN = 0.0052;
const MAX_GROWTH = 7;

/** Drawn this many times larger than life, a ball is too far away for its seams to be seen. */
const SPECK = 4;

/** Metres from a hand, a glove or the bat within which the ball has its true size, and full growth. */
const TRUE_SIZE = 0.4;
const FULL_GROWTH = 4;
/** A flight that ends higher than this above the ground did not end on the ground. */
const BOUNCE = 0.1;

const metresBetween = (a: Vec3, b: Vec3): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Where one stretch of the ball's way meets the next, if somebody or a bat is there. */
const touchedAt = (
  before: BallSegment | undefined,
  after: BallSegment | undefined,
): Vec3 | null => {
  if (before?.kind === "flight" && after?.kind === "held") return before.to;
  if (after?.kind === "flight" && before?.kind === "held") return after.from;
  if (before?.kind !== "flight" || after?.kind !== "flight") return null;
  const [x, y, z] = after.from;
  return y - groundHeight(x, z) > BOUNCE ? after.from : null;
};

/** 0 where the ball has to fit a hand, a glove or the bat, 1 where it is on its own. */
export const freedomOf = ({ ball }: Pick<BallMoment, "ball">, t: number, at: Vec3): number => {
  let now = 0;
  while (now < ball.length - 1 && ball[now + 1].t0 <= t) now++;
  if (!ball[now] || ball[now].kind === "held") return 0;
  // A recorded flight has many samples. Neither those nor a wall
  // rebound are contacts with a person. Scale only at the actual ends.
  const recordedJoin = (s?: BallSegment) => s?.kind === "flight" && s.continuation !== undefined;
  let first = now,
    last = now;
  while (first > 0 && recordedJoin(ball[first])) first--;
  while (recordedJoin(ball[last + 1])) last++;
  const ends = [touchedAt(ball[first - 1], ball[first]), touchedAt(ball[last], ball[last + 1])];
  const metres = Math.min(...ends.map((end) => (end ? metresBetween(end, at) : Infinity)));
  const k = Math.min(1, Math.max(0, (metres - TRUE_SIZE) / (FULL_GROWTH - TRUE_SIZE)));
  return k * k * (3 - 2 * k);
};

/**
 * Light of its own: enough to follow a speck across the grass or against the sky, hardly any up
 * close. On the ground nothing is behind it but the ground, and a glow makes it look pasted on.
 */
const GLOW = { near: 0.08, far: 0.25, followed: 0.4 };
/** Metres off the ground at which it may shine as in the air. Slower for one that shines the most, or
 * it would flash with every hop. */
const ALOFT = { usual: 0.3, followed: 1 };
/** Metres off the ground up to which its own shadow and the color of the ground reach it. */
const NEAR_GROUND = 0.12;
/** Metres to the outfield wall from which a ball throws its shadow on it. */
const NEAR_WALL = 1.5;
/** What light that comes back up from the ground does to white leather. */
const FROM_BELOW: Record<Surface, Vec3> = {
  grass: [0.82, 0.94, 0.62],
  dirt: [1.12, 0.92, 0.74],
  chalk: [1, 0.94, 0.86],
};
/**
 * How much of the ball each hand is round, and how far the rim stands up past the middle of the
 * ball, in its radii, with the hand open and shut. Fingers let far more light through than a glove.
 */
const HOLDS = {
  glove: { round: 1, open: 0.5, shut: 2 },
  bare: { round: 0.5, open: -0.4, shut: 0.2 },
};
/** Seconds a television camera's shutter is open for one picture of play at full speed. */
const SHUTTER = 1 / 2000;

/** How much larger a ball is drawn from afar for somebody who has to hit it. */
const STANDS_OUT = 1.9;
/**
 * The camera flies close behind a ball that was hit, so it is hardly ever larger than life.
 * Seen from the plate, for whoever wants less movement, it must be larger to be seen.
 */
const FOLLOWED = { near: 2, far: 4.5 };

export interface BallMoment {
  ball: readonly BallSegment[];
  time: number;
  /** How it is turned. Asked only while somebody could see it: a hand takes time to work out. */
  turned?: () => BallTurn;
  /** What is round it while somebody holds it. Asked only while that shows, for the same reason. */
  hold?: () => BallHold | null;
  /** Seconds of play in each second of the viewer's. */
  rate?: number;
}

export class BallView {
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;

  private standsOut = false;
  private followed: keyof typeof FOLLOWED | null = null;

  constructor(private readonly scene: Scene) {
    this.mesh = new Mesh(baseballShape(), movesByItself(baseballMaterial()));
    // Its own shadow is drawn exactly: on the ground by shadowBall, on whoever is close by ballShade.
    this.mesh.receiveShadow = true;
    shadowBall(this.mesh);
    scene.add(this.mesh);
  }

  /** Makes it easy to follow. */
  standOut(): void {
    this.standsOut = true;
  }

  /** Draws it over whatever is marked on the picture. */
  overMarks(): void {
    this.mesh.renderOrder = 71;
    this.mesh.material.transparent = true;
  }

  /** Everybody looks at it now: from near, with a camera that flies along, or from afar. */
  follow(from: keyof typeof FOLLOWED | null): void {
    this.followed = from;
  }

  update(
    at: Vec3 | null,
    { ball, time, turned, hold: held, rate = 1 }: BallMoment,
    camera: PerspectiveCamera,
  ): void {
    this.mesh.visible = at !== null;
    if (!at) return lightRound(this, null);
    const [x, y, z] = at;
    this.mesh.position.set(x, y, z);
    const metres = camera.position.distanceTo(this.mesh.position);
    const pictureHeight = 2 * metres * Math.tan((camera.fov * Math.PI) / 360);
    const least =
      MIN_SCREEN * (this.followed ? FOLLOWED[this.followed] : this.standsOut ? STANDS_OUT : 1);
    const wanted = (least * pictureHeight) / (2 * BALL_RADIUS);
    const grown = Math.min(MAX_GROWTH, Math.max(1, wanted)) - 1;
    const freedom = freedomOf({ ball }, time, at);
    const size = 1 + grown * freedom;
    this.mesh.scale.setScalar(size);
    const ground = groundHeight(x, z);
    const up = Math.max(0, y - ground - BALL_RADIUS);
    // However large it is drawn, it lies on the ground, not in it.
    this.mesh.position.y = Math.max(BALL_RADIUS * size + ground, y);
    const { material } = this.mesh;
    camera.updateMatrixWorld();
    const [across, upward, depth] = new Vector3(x, y, z).project(camera).toArray();
    const inPicture = Math.max(Math.abs(across), Math.abs(upward), depth) < 1.1;
    const inHand = ball.findLast(({ t0 }) => t0 <= time)?.kind === "held";
    const hold = (inPicture && wanted < SPECK && held?.()) || null;
    const far = Math.min(1, Math.max(0, wanted / 2));
    // From below, against the sky, it would be nearly black.
    const aloft = Math.min(1, up / (this.followed ? ALOFT.followed : ALOFT.usual));
    const speck = Math.min(1, Math.max(0, wanted - 1));
    const inAir = this.followed ? GLOW.followed : GLOW.near + (GLOW.far - GLOW.near) * far;
    // In a hand, as on the ground, it is no brighter than what is round it.
    const shining = aloft * (1 - (hold?.share ?? Number(inHand)));
    material.emissiveIntensity = GLOW.far * speck * (1 - shining) + inAir * shining;
    const around = material.userData.around as Surroundings;
    around.ground.value = Math.max(0, 1 - up / NEAR_GROUND);
    around.below.value.set(...FROM_BELOW[surfaceAt([x, z])]);
    around.soil.value = soilOf(ball, time);
    if (hold) {
      const { bare, glove } = HOLDS;
      const [inBare, inGlove] = [bare, glove].map((hand) => lerp(hand.open, hand.shut, hold.shut));
      around.opens.value.set(
        ...hold.opens,
        lerp(bare.round, glove.round, hold.gloved) * hold.share,
      );
      around.rim.value.set(lerp(inBare, inGlove, hold.gloved), hold.shut);
    } else around.opens.value.w = 0;
    // On its own only the park's shadow map throws its shadow on the wall, which is close by then.
    this.mesh.castShadow = !inHand && distanceToWall(x, z) < NEAR_WALL;
    lightRound(this, {
      at,
      gloved: hold && hold.gloved,
      metres,
      inPicture,
      size: (2 * BALL_RADIUS) / pictureHeight,
    });
    // Drawn larger than life, it still spins and rolls, until it is a speck without seams. In a
    // hand that far away nobody sees how it is turned.
    const seen = wanted < (freedom > 0 ? SPECK : 1) ? turned?.() : undefined;
    if (seen) this.mesh.quaternion.set(...seen.turn);
    const smear = (material.userData.smear as Smear).value;
    smear.set(...(seen?.axis ?? [0, 0, 0])).multiplyScalar((seen?.spin ?? 0) * rate * SHUTTER);
    smear.applyQuaternion(this.mesh.quaternion.clone().conjugate());
  }

  dispose(): void {
    lightRound(this, null);
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
