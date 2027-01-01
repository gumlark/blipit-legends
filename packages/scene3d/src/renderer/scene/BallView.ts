import type { BufferGeometry, Material, PerspectiveCamera, Scene } from "three";
import { Mesh, Vector3 } from "three";

import type { Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import { type Surface, surfaceAt } from "../../field/playingSurface";
import { lerp } from "../../motion/vec";
import type { BallHold } from "../../timeline/ballHold";
import { marksOf } from "../../timeline/ballSoil";
import type { BallTurn } from "../../timeline/ballTurn";
import type { BallSegment } from "../../timeline/types";
import { distanceToWall } from "../ballpark/layout";
import { lightRound } from "../ballShade";
import { movesByItself } from "../finish/moving";
import type { Smear, Surroundings } from "./baseball";
import { baseballMaterial, baseballShape } from "./baseball";
import { shadowBall, shadowFar } from "./contactSources";

/**
 * The ball has its real size, near and far. Only where that is less than one dot of the page, as in
 * the outfield on an upright phone, is it drawn as large as this many dots, so that it doesn't flicker.
 */
const LEAST_DOTS = 1;
/** Who wants less movement watches a hit from the plate, up to the next pitch. */
const LEAST_FROM_AFAR = 1.5;
/** For whoever has to hit it, the smallest share of the picture's height that a pitch has. */
const PITCH = 0.0099;
/** Below this share of the picture's height it shines more and more, to be found against the sky. */
const FAINT = 0.0052;
const MAX_GROWTH = 7;

/** Dots high that a ball is where its shadow begins to lose its shape, and where only a spot is left. */
const SHAPELESS = { from: 4, until: 1.5 };

/** This many times smaller than where it begins to shine, a ball is too far away for its seams to be seen. */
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
/** Metres that the lawn's blades reach up a ball; see LAWNS in ballpark/turf.ts. */
const GRASS = 0.042;
/** Metres to the outfield wall from which a ball throws its shadow on it. */
const NEAR_WALL = 1.5;
/** What light that comes back up from the ground does to white leather. */
const FROM_BELOW: Record<Surface, Vec3> = {
  grass: [0.72, 1.12, 0.42],
  dirt: [1.12, 0.92, 0.74],
  chalk: [1, 0.94, 0.86],
};
/**
 * How much of the ball each hand is round, and how far the rim stands up past the middle of the
 * ball, in its radii, with the hand open and shut. Fingers let far more light through than a glove:
 * white leather under them stays about as light as a shirt that is in the shade too.
 */
const HOLDS = {
  glove: { round: 1, open: 0.5, shut: 2 },
  bare: { round: 0.25, open: -0.4, shut: 0.2 },
};
/** Seconds a television camera's shutter is open for one picture of play at full speed. */
const SHUTTER = 1 / 2000;

/** The pitcher had it last. Not so a ball that was hit before, while he takes the next one. */
const isFromPitcher = (ball: readonly BallSegment[], t: number): boolean => {
  const held = ball.findLast((part) => part.t0 <= t && part.kind === "held");
  return held?.kind === "held" && held.by === "P";
};

export interface BallMoment {
  ball: readonly BallSegment[];
  time: number;
  /** How it is turned. Asked only while somebody could see it: a hand takes time to work out. */
  turned?: () => BallTurn;
  /** What is round it while somebody holds it. Asked only while that shows, for the same reason. */
  hold?: () => BallHold | null;
  /** Seconds of play in each second of the viewer's. */
  rate?: number;
  /** How high the picture is, in dots of the page, or in those drawn if they are fewer. */
  dots?: number;
}

export class BallView {
  private readonly mesh: Mesh<BufferGeometry, Material & { emissiveIntensity: number }>;

  private isPitch = false;
  private followed: "near" | "far" | null = null;

  constructor(
    private readonly scene: Scene,
    mesh?: BallView["mesh"],
  ) {
    this.mesh = mesh ?? new Mesh(baseballShape(), movesByItself(baseballMaterial()));
    // Its own shadow is drawn exactly: on the ground by shadowBall, on whoever is close by ballShade.
    this.mesh.receiveShadow = true;
    shadowBall(this.mesh);
    scene.add(this.mesh);
  }

  /** Somebody has to hit it, so a pitch is a little larger until it was hit. */
  standOut(): void {
    this.isPitch = true;
  }

  /** Draws it over whatever is marked on the picture. */
  overMarks(): void {
    this.mesh.renderOrder = 71;
    this.mesh.material.transparent = true;
  }

  /** Everybody looks at it now: from near, with a camera that flies along, or from afar. */
  follow(from: "near" | "far" | null): void {
    this.followed = from;
  }

  update(
    at: Vec3 | null,
    { ball, time, turned, hold: held, rate = 1, dots = 720 }: BallMoment,
    camera: PerspectiveCamera,
  ): void {
    this.mesh.visible = at !== null;
    if (!at) return lightRound(this, null);
    const [x, y, z] = at;
    this.mesh.position.set(x, y, z);
    const metres = camera.position.distanceTo(this.mesh.position);
    const pictureHeight = 2 * metres * Math.tan((camera.fov * Math.PI) / 360);
    const share = (2 * BALL_RADIUS) / pictureHeight;
    const wanted = FAINT / share;
    const least =
      this.isPitch && !this.followed && isFromPitcher(ball, time)
        ? PITCH
        : (this.followed === "far" ? LEAST_FROM_AFAR : LEAST_DOTS) / dots;
    const grown = Math.min(MAX_GROWTH, Math.max(1, least / share)) - 1;
    const freedom = freedomOf({ ball }, time, at);
    const size = 1 + grown * freedom;
    this.mesh.scale.setScalar(size);
    const { from, until } = SHAPELESS;
    const high = size * share * dots;
    shadowFar.set(this.mesh, Math.min(1, Math.max(0, (from - high) / (from - until))));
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
    const surface = surfaceAt([x, z]);
    around.below.value.set(...FROM_BELOW[surface]);
    around.grass.value.set(surface === "grass" && around.ground.value > 0 ? GRASS : 0, ground);
    const { soil, wear } = marksOf(ball, time);
    around.soil.value = soil;
    around.wear.value = wear;
    if (hold) {
      const { bare, glove } = HOLDS;
      const [inBare, inGlove] = [bare, glove].map((hand) => lerp(hand.open, hand.shut, hold.shut));
      around.opens.value.set(
        ...hold.opens,
        lerp(bare.round, glove.round, hold.gloved) * hold.share,
      );
      around.rim.value.set(
        lerp(inBare, inGlove, hold.gloved),
        hold.shut * hold.gloved,
        (1 - hold.gloved) * hold.share,
      );
    } else around.opens.value.w = around.rim.value.z = 0;
    // On its own only the park's shadow map throws its shadow on the wall, which is close by then.
    this.mesh.castShadow = !inHand && distanceToWall(x, z) < NEAR_WALL;
    // Drawn larger than life, it still spins and rolls, until it is a speck without seams. In a
    // hand that far away nobody sees how it is turned.
    const seen = wanted < (freedom > 0 ? SPECK : 1) ? turned?.() : undefined;
    if (seen) this.mesh.quaternion.set(...seen.turn);
    lightRound(this, {
      at,
      gloved: hold && hold.gloved,
      metres,
      inPicture,
      size: share,
      spin: seen?.spin,
    });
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
