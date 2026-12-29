import { Bone, Matrix4, Quaternion, Skeleton, Vector3 } from "three";

import type { HairBodies, HairSpec } from "../../../physics/hairBodies";
import type { Mover, PicturePhysics } from "../../../physics/picturePhysics";
import type { BatCarry } from "../../types";
import { sinceLast } from "../clearance";
import { headCorners, keepOut, MIDDLE, type Vector } from "./hairFall";
import type { Shirt } from "./shirt";

/** The bones of the body that hair is on. Those of the chains come after them. */
export const HAIR_BONES = ["head", "neck_01", "spine_03"] as const;
export const ON_HEAD = 0;

/** How one kind of hair moves. */
export interface Sway {
  /** Share of its speed that air takes in a second. */
  air: number;
  /** Share of its movement about the head that rubbing on other hair takes in a second. */
  rub: number;
  /** How strongly each link goes on from the one above, per second squared. */
  bend: number;
  /** How strongly it keeps its shape, at the root and at the tip, per second squared. */
  shape: readonly [root: number, tip: number];
  /** With real physics: radians that it sags at the root if it is held out level. */
  sags: number;
  /** With real physics: radians that it can lift where it is fast. */
  lifts: number;
}

/** Hair that swings, as a few links from the first, which is fast on the head, to the tip. */
export interface Chain {
  links: readonly Vector[];
  /** Chains of loose hair stand side by side around the head, at these degrees. */
  around?: number;
}
export interface Chains {
  chains: readonly Chain[];
  sway: Sway;
  /** Metres that the middle of this hair stays off the shirt. */
  off: number;
  /** A beard, which hangs from the chin and never gets to the back of the head. */
  ahead?: boolean;
}

/** How much of a corner follows each bone, from the bone of the first link of the first chain. */
export type Hold = readonly [bones: number[], weights: number[]];
const boneOf = (chains: Chains, chain: number, link: number): number => {
  if (link === 0) return ON_HEAD;
  const before = chains.chains.slice(0, chain).reduce((sum, c) => sum + c.links.length - 1, 0);
  return HAIR_BONES.length + before + link - 1;
};
/** What a corner follows that is `down` links along a chain; between two chains, it follows both. */
export const holdAt = (chains: Chains, chain: number, down: number): Hold => {
  const last = chains.chains.length - 1;
  const left = Math.min(Math.max(0, Math.floor(chain)), last);
  const right = Math.min(left + 1, last);
  const aside = Math.min(1, Math.max(0, chain - left));
  const bones: number[] = [];
  const weights: number[] = [];
  for (const [c, share] of [
    [left, 1 - aside],
    [right, aside],
  ] as const) {
    // prettier-ignore
    const end = chains.chains[c].links.length - 1;
    const at = Math.min(Math.max(0, down), end);
    const link = Math.min(Math.floor(at), end - 1);
    bones.push(boneOf(chains, c, link), boneOf(chains, c, link + 1));
    weights.push(share * (1 - (at - link)), share * (at - link));
  }
  return [bones, weights];
};

/** Links of loose hair around the back of the head, from one ear to the other. */
const LINKS = [0, 1, 2, 3, 4];
export const curtain = (
  { from, to, out }: { from: number; to: number; out: number },
  sway: Sway,
  hangAt: (around: number, y: number, out: number) => Vector,
): Chains => ({
  sway,
  off: out * 0.75,
  chains: [-72, -36, 0, 36, 72].map((side) => ({
    around: 180 + side,
    links: LINKS.map((link) => hangAt(180 + side, from + (to - from) * (link / 4), out)),
  })),
});

const GRAVITY = 9.8;
/** Seconds of one step; longer pictures take several. */
const STEP = 1 / 90;
/** After a longer gap or a jump, hair hangs as if nothing had happened. */
const GAP = 0.35;
const JUMP = 1.2;
/** Seconds in which hair that isn't asked to swing any more comes to hang; longer than a gap. */
const DROPS = 0.4;
/** Coarser steps do for hair that nobody saw fall. */
const SETTLING = { steps: 45, step: 1 / 45 };
/** Metres a second, about the head. */
const FASTEST = 1.8;
/** Slower than this, nobody sees it move. */
const RESTS = 0.004;
/** Metres that each link of loose hair may move over its neighbors, more than the one above it. */
const SLIP = 0.018;
/** Metres that a shirt can hold hair off its place before that hair gives in and lies down on it. */
const HELD = 0.05;
/** Metres a second at which it then slides away from the neck. */
const SLIDES = 1;
/** How much thicker, in metres, hair is where it lies. */
const PILED = 0.01;
/** More air than there is brings hair to rest sooner. */
const CALM = 8;

interface Link {
  bone: Bone;
  /** The bone while the hair hangs still. */
  hangs: Matrix4;
  rest: Vector3;
  long: number;
  /** Per second squared. */
  shape: number;
  at: Vector3;
  before: Vector3;
  speed: Vector3;
  /** Where it would be if it were stiff, a step ago. */
  stiff: Vector3;
  /** Whether the shirt keeps it away from there, 0 to 1. */
  held: number;
}

const ABOVE = new Vector3();
const along = new Vector3();
const onward = new Quaternion();
const point = new Vector3();
const wanted = new Vector3();
const turn = new Quaternion();
const lean = new Quaternion();
const sideways = new Vector3();
const outside = new Vector3();
const middle = new Vector3();
const whole = new Matrix4();
const inverse = new Matrix4();
const ONE = new Vector3(1, 1, 1);
const NOWHERE = new Vector3();
let skull: Float32Array[] | null = null;
/** Metres by which hair could get further than it is long, with a shirt that bulges. */
const FURTHER = 0.1;
/** Metres a second. Whoever goes slower has hair that hangs down when he is first seen. */
const STROLLS = 0.5;
/** Metres between the places that carry hair. They are round, and three times as large. */
const SPOTS_APART = 0.05;

const sideOf = (around: number): Vector3 =>
  new Vector3(Math.cos((around * Math.PI) / 180), 0, -Math.sin((around * Math.PI) / 180));

/** Short hair only goes along with the body. */
const STIFF: Chains = {
  chains: [],
  off: 0,
  sway: { air: 0, rub: 0, bend: 0, shape: [0, 0], sags: 1, lifts: 1 },
};

/** Hair that hangs, blows back at a run and swings on when the head stops. */
export class HairSwing implements Mover {
  /** For everything on this head that has hair chains. */
  readonly skeleton: Skeleton;
  private readonly chains: { root: Vector3; links: Link[]; aside: Vector3 | null; away: Vector3 }[];
  private readonly from: Matrix4;
  private readonly head: Bone;
  /** The head at the last picture, and between that and this one. */
  private readonly last = { at: new Vector3(), turn: new Quaternion() };
  private readonly now = { at: new Vector3(), turn: new Quaternion() };
  private readonly posed = { at: new Vector3(), turn: new Quaternion() };
  private readonly size = new Vector3();
  /** From the bind pose to the world and back, for the head. */
  private readonly skull = { out: new Matrix4(), back: new Matrix4() };
  /** How far the body has yet to come to where this picture shows it. */
  private readonly behind = new Vector3();
  /** The air, in metres a second. It only blows while hair settles on somebody who runs. */
  private readonly wind = new Vector3();
  /** Nothing is known yet about how fast the head goes. */
  private fresh = true;
  /** It hung still and goes on from there, instead of starting anew. */
  private takenUp = false;
  /** When it was let down, as the time of a picture; null while it swings. */
  private let: { from: number; at: number } | "hangs" | null = "hangs";
  private readonly sway: Sway;
  private readonly off: number;
  private readonly ahead: boolean;
  private time: number | null = null;
  private readonly spot: Vector = [0, 0, 0];
  private readonly links: Link[];
  readonly spec: HairSpec;
  passed = 0;
  /** Which places of the shirt it can lie on. */
  private readonly reaches: readonly number[];
  /** Those places at the last picture, at this one, and between the two. */
  private readonly cloth: Record<"last" | "posed" | "now", Float64Array>;
  /** Whether it was where physics left it, a picture ago. */
  private followed = false;

  constructor(
    given: Chains | null,
    body: Skeleton,
    private readonly object: { matrixWorld: Matrix4; updateWorldMatrix(up: boolean, down: boolean): void }, // prettier-ignore
    private readonly shirt: Shirt | null = null,
    private readonly physics: PicturePhysics | null = null,
  ) {
    const { chains, sway, off, ahead = false } = given ?? STIFF;
    this.off = off;
    this.ahead = ahead;
    const bones = HAIR_BONES.map((name) => body.getBoneByName(name)!);
    const inverses = bones.map((bone) => body.boneInverses[body.bones.indexOf(bone)].clone());
    [this.head] = bones;
    this.from = inverses[0];
    this.chains = chains.map(({ links, around }) => ({
      root: new Vector3(...links[0]),
      away: new Vector3(links[0][0], 0, links[0][2] - MIDDLE[2]).normalize(),
      aside: around === undefined ? null : sideOf(around),
      links: links.slice(1).map((rest, i): Link => {
        const bone = new Bone();
        bone.matrixAutoUpdate = false;
        // Until it is asked to swing, hair goes along with the head as if it were stiff.
        bone.matrix.copy(this.from).multiply(whole.makeTranslation(...rest));
        this.head.add(bone);
        bones.push(bone);
        inverses.push(new Matrix4().makeTranslation(...rest).invert());
        const down = links.length > 2 ? i / (links.length - 2) : 1;
        return {
          bone,
          hangs: bone.matrix.clone(),
          rest: new Vector3(...rest),
          long: new Vector3(...rest).distanceTo(point.set(...links[i])),
          shape: sway.shape[0] + (sway.shape[1] - sway.shape[0]) * down,
          at: new Vector3(),
          before: new Vector3(),
          speed: new Vector3(),
          stiff: new Vector3(),
          held: 0,
        };
      }),
    }));
    this.links = this.chains.flatMap(({ links }) => links);
    this.sway = sway;
    const roots = this.chains.map(({ root }) => root);
    const long = Math.max(0, ...this.chains.map(({ links }) => links.reduce((sum, l) => sum + l.long, 0))); // prettier-ignore
    this.reaches = shirt?.within(long + FURTHER, roots, SPOTS_APART) ?? [];
    const places = () => new Float64Array(this.reaches.length * 6);
    this.cloth = { last: places(), posed: places(), now: places() };
    this.spec = {
      strands: this.chains.map(({ root, links }) => ({ root, ends: links.map((l) => l.rest) })),
      thick: off * 0.8,
      sags: sway.sags,
      lifts: sway.lifts,
      skull: ahead ? null : (skull ??= headCorners()),
      spots: this.reaches.length,
      size: 1,
    };
    this.skeleton = new Skeleton(bones, inverses);
  }

  /**
   * Moves the hair on to the time of this picture. Call once the body has its pose.
   * `gradually` says that everybody could see it hang still until now, so that it may not jump.
   * Says whether it still moves.
   */
  update(carry: BatCarry, gradually = false): boolean {
    if (this.chains.length === 0) return false;
    this.let = null;
    const { last, posed } = this;
    this.object.updateWorldMatrix(true, false);
    this.head.updateWorldMatrix(true, false);
    this.shirt?.pose();
    // From the bind pose to the world, as the head is now.
    whole.multiplyMatrices(this.head.matrixWorld, this.from);
    whole.decompose(posed.at, posed.turn, this.size);
    const passed = sinceLast(this.time, carry);
    this.time = carry.time;
    this.passed = passed;
    const anew = passed > GAP || posed.at.distanceTo(last.at) > JUMP;
    if (this.physics?.ready && this.follow(this.physics, anew, gradually)) return false;
    // What physics let go of starts anew without it.
    this.moveAlone(passed, anew || this.followed, gradually);
    this.followed = false;
    last.at.copy(posed.at);
    last.turn.copy(posed.turn);
    this.pose();
    return this.moves(NOWHERE);
  }

  private moves(along: Vector3): boolean {
    return this.links.some(({ speed }) => speed.distanceTo(along) > RESTS);
  }

  /** Without physics: by a few rules of our own. */
  private moveAlone(passed: number, anew: boolean, gradually: boolean): void {
    const { last, now, posed } = this;
    if (gradually) {
      now.at.copy(posed.at);
      now.turn.copy(posed.turn);
      this.takeUp();
      this.fresh = this.takenUp = true;
    } else if (anew) {
      for (const { root, links } of this.chains)
        for (const link of links) {
          link.stiff.copy(link.rest).applyMatrix4(whole);
          // It falls from straight out, so that it ends up on the shirt, however bent the back is.
          wanted.set(root.x, 0, root.z - MIDDLE[2]).setLength(link.rest.distanceTo(root));
          link.at.copy(root).add(wanted).applyMatrix4(whole);
          link.speed.set(0, 0, 0);
        }
      now.at.copy(posed.at);
      now.turn.copy(posed.turn);
      this.settle(this.sway.air + CALM);
      this.fresh = true;
      this.takenUp = false;
    } else if (passed > 0 && this.fresh) {
      // A picture that opens on somebody who runs already shows hair that is blown back already.
      this.wind.copy(last.at).sub(posed.at).divideScalar(passed);
      now.at.copy(posed.at);
      now.turn.copy(posed.turn);
      for (const { links } of this.chains)
        for (const link of links) this.place(link.rest, link.stiff);
      if (this.takenUp) this.takeUp();
      else this.settle(this.sway.air);
      for (const { links } of this.chains)
        for (const { speed } of links) speed.copy(this.wind).negate();
      this.wind.set(0, 0, 0);
      this.fresh = this.takenUp = false;
    } else if (passed > 0) {
      const steps = Math.ceil(passed / STEP);
      for (let step = 1; step <= steps; step++) {
        now.at.lerpVectors(last.at, posed.at, step / steps);
        now.turn.slerpQuaternions(last.turn, posed.turn, step / steps);
        this.step(passed / steps, this.sway.air);
      }
    }
  }

  /** Lets the hair down for as long as nobody looks closely. That costs next to nothing. */
  hang({ time }: BatCarry): void {
    if (this.let === "hangs") return;
    this.physics?.leave(this);
    this.followed = false;
    // A replay goes back in time.
    const { from, at } = this.let && time >= this.let.at ? this.let : { from: time, at: time };
    const left = DROPS - (at - from);
    const share = left > time - at ? (time - at) / left : 1;
    for (const { links } of this.chains)
      for (const { bone, hangs } of links) {
        bone.matrix.elements.forEach((value, i, all) => {
          all[i] = value + (hangs.elements[i] - value) * share;
        });
        bone.matrixWorldNeedsUpdate = true;
      }
    this.let = share === 1 ? "hangs" : { from, at: time };
  }

  /**
   * Has physics move it on, together with everybody else's hair, or starts anew in it. Says whether
   * there is any.
   */
  private follow(physics: PicturePhysics, anew: boolean, gradually: boolean): boolean {
    const { last, now, posed, cloth, links, passed } = this;
    const seen = gradually || (!this.followed && !anew);
    this.spec.size = this.size.y;
    this.shirt?.placesOf(this.reaches, cloth.posed);
    if (!seen && !anew && !this.fresh) {
      if (passed > 0) physics.ask(this);
      return true;
    }
    if (!seen && !anew && passed === 0) return true;
    const first = seen || anew;
    // How fast the head goes, which only the second picture tells.
    const goes = first ? NOWHERE : new Vector3().subVectors(posed.at, last.at).divideScalar(passed);
    now.at.copy(posed.at);
    now.turn.copy(posed.turn);
    if (anew && !seen) this.holdOut();
    else this.takeUp();
    for (const { at } of links) this.shirt?.push(at, this.off, NOWHERE);
    // From here on it is as if nothing had moved until now.
    this.arrive();
    // Hair that nobody saw fall is where the air it runs into has blown it.
    const falls = first ? !seen : !this.takenUp && goes.length() > STROLLS;
    if (falls && !physics.settle(this, physics.airAt(this.time!, this.wind).sub(goes)))
      return false;
    this.wind.set(0, 0, 0);
    for (const { speed } of links) speed.copy(goes);
    this.fresh = first;
    this.takenUp = seen;
    this.followed = true;
    this.pose();
    return true;
  }

  /** This picture is the last one from now on. */
  private arrive(): void {
    const { last, posed, cloth } = this;
    last.at.copy(posed.at);
    last.turn.copy(posed.turn);
    cloth.last.set(cloth.posed);
  }

  put(bodies: HairBodies): void {
    bodies.put(this.last.at, this.last.turn, this.links, this.cloth.last);
  }

  aim(bodies: HairBodies, share: number): void {
    const { last, now, posed, cloth } = this;
    now.at.lerpVectors(last.at, posed.at, share);
    now.turn.slerpQuaternions(last.turn, posed.turn, share);
    for (let i = 0; i < cloth.now.length; i++)
      cloth.now[i] = cloth.last[i] + (cloth.posed[i] - cloth.last[i]) * share;
    bodies.aim(now.at, now.turn, cloth.now);
  }

  show(bodies: HairBodies): boolean {
    const { last, now, posed, passed } = this;
    bodies.read(this.links);
    const goes = passed > 0 ? middle.copy(posed.at).sub(last.at).divideScalar(passed) : NOWHERE;
    now.at.copy(posed.at);
    now.turn.copy(posed.turn);
    this.arrive();
    this.pose();
    return this.moves(goes);
  }

  giveUp(): void {
    this.moveAlone(Infinity, true, false);
    this.followed = false;
    this.arrive();
    this.pose();
  }

  /** Holds every chain out from the head just as far as it takes to clear the shirt. */
  private holdOut(): void {
    for (const { root, links, away } of this.chains) {
      sideways.set(away.z, 0, -away.x).negate();
      for (let degrees = 0; degrees <= 90; degrees += 15) {
        turn.setFromAxisAngle(sideways, (degrees * Math.PI) / 180);
        let clear = true;
        for (const { rest, at, speed } of links) {
          this.place(at.copy(rest).sub(root).applyQuaternion(turn).add(root), at);
          this.shirt?.push(point.copy(at), this.off, NOWHERE);
          clear &&= point.distanceTo(at) < 1e-4;
          speed.set(0, 0, 0);
        }
        if (clear) break;
      }
    }
  }

  private place(rest: Vector3, out: Vector3): Vector3 {
    return out.copy(rest).multiply(this.size).applyQuaternion(this.now.turn).add(this.now.at);
  }

  /** Every link is where it went along with the head to. */
  private takeUp(): void {
    for (const { links } of this.chains)
      for (const { at, bone, speed } of links) {
        at.setFromMatrixPosition(bone.matrix).applyMatrix4(this.head.matrixWorld);
        speed.set(0, 0, 0);
      }
  }

  private settle(air: number): void {
    for (let step = 0; step < SETTLING.steps; step++) this.step(SETTLING.step, air);
  }

  private step(seconds: number, air: number): void {
    const { rub, bend } = this.sway;
    this.skull.out.compose(this.now.at, this.now.turn, this.size);
    this.skull.back.copy(this.skull.out).invert();
    this.behind.copy(this.now.at).sub(this.posed.at);
    const slowed = Math.exp(-air * seconds);
    const rubbed = 1 - Math.exp(-rub * seconds);
    for (const { root, links, aside, away } of this.chains) {
      outside.copy(away).applyQuaternion(this.now.turn);
      if (aside) sideways.copy(aside).applyQuaternion(this.now.turn);
      let slip = 0;
      const above = this.place(root, ABOVE);
      let from = root;
      onward.copy(this.now.turn);
      for (const link of links) {
        const { at, before, speed, rest, long, shape, stiff } = link;
        before.copy(at);
        speed.lerp(this.wind, 1 - slowed);
        // Hairs rub on each other, which calms them down to the way the head goes.
        this.place(rest, wanted);
        point.copy(wanted).sub(stiff).divideScalar(seconds);
        stiff.copy(wanted);
        speed.lerp(point, rubbed);
        // Both are where they will be, and the hair is still where it was.
        point.multiplyScalar(seconds).add(at);
        speed.addScaledVector(wanted.sub(point), shape * (1 - 0.8 * link.held) * seconds);
        // Nor does hair fold: it goes on the way it came.
        along.copy(rest).sub(from).multiply(this.size);
        wanted.copy(along).applyQuaternion(onward).add(above).sub(point);
        speed.addScaledVector(wanted, bend * (1 - 0.7 * link.held) * seconds);
        speed.y -= GRAVITY * seconds;
        // However much a body jerks, no hair cracks like a whip.
        speed.sub(point.sub(at).divideScalar(seconds)).clampLength(0, FASTEST);
        speed.add(point);
        at.addScaledVector(speed, seconds);
        if (aside) {
          // Hair that bends over a collar stays beside the hair next to it.
          slip += SLIP;
          const gone = point.copy(at).sub(stiff).dot(sideways);
          at.addScaledVector(sideways, Math.min(slip, Math.max(-slip, gone)) - gone);
        }
        this.fasten(at, above, long);
        if (!this.ahead) this.leaveHead(at);
        this.leaveShirt(link, above, seconds);
        this.fasten(at, above, long);
        // Better a little longer than under the shirt.
        this.shirt?.push(at, this.offOf(link), this.behind);
        speed.copy(at).sub(before).divideScalar(seconds);
        onward.setFromUnitVectors(
          along.applyQuaternion(this.now.turn).normalize(),
          point.copy(at).sub(above).normalize(),
        );
        onward.multiply(this.now.turn);
        above.copy(at);
        from = rest;
      }
    }
  }

  /** Hair doesn't stretch. */
  private fasten(at: Vector3, above: Vector3, long: number): void {
    at.sub(above)
      .setLength(long * this.size.y)
      .add(above);
  }

  private leaveHead(at: Vector3): void {
    const { spot } = this;
    point.copy(at).applyMatrix4(this.skull.back);
    spot[0] = point.x;
    spot[1] = point.y;
    spot[2] = point.z;
    if (keepOut(spot)) at.set(spot[0], spot[1], spot[2]).applyMatrix4(this.skull.out);
  }

  /** Hair that lies down does so on the hair under it. */
  private offOf({ held }: Link): number {
    return this.off + PILED * held;
  }

  /** Neither the end of a link nor its middle may be under the shirt. */
  private leaveShirt(link: Link, above: Vector3, seconds: number): void {
    const { shirt, behind } = this;
    if (!shirt) return;
    const { at, stiff } = link;
    const off = this.offOf(link);
    wanted.copy(at);
    shirt.push(at, off, behind);
    point.copy(at).add(above).multiplyScalar(0.5);
    middle.copy(point);
    shirt.push(point, off, behind);
    // Its end has to move further, because the hair above it stays.
    at.addScaledVector(point.sub(middle), 1.4);
    const pushed = wanted.subVectors(at, wanted).length();
    const apart = pushed > 0 ? point.subVectors(at, stiff).dot(wanted) / pushed : 0;
    link.held += (Math.min(1, Math.max(0, apart / HELD)) - link.held) * Math.min(1, 12 * seconds);
    const lies = middle.subVectors(at, above).normalize().dot(outside);
    at.addScaledVector(outside, link.held * Math.max(0, 1 - 1.4 * lies) * SLIDES * seconds);
  }

  /**
   * Turns every link the way the hair below it runs. Turned the way it runs above, hair that lies
   * down would sag into the shirt right behind every bend.
   */
  private pose(): void {
    inverse.copy(this.head.matrixWorld).invert();
    for (const { root, links } of this.chains) {
      this.place(root, ABOVE);
      links.forEach(({ bone, rest, at }, i) => {
        const [from, to] = i + 1 < links.length ? [rest, links[i + 1].rest] : [i ? links[i - 1].rest : root, rest]; // prettier-ignore
        const [above, below] = i + 1 < links.length ? [at, links[i + 1].at] : [i ? links[i - 1].at : ABOVE, at]; // prettier-ignore
        wanted.copy(to).sub(from).applyQuaternion(this.now.turn).normalize();
        lean.setFromUnitVectors(wanted, point.copy(below).sub(above).normalize());
        turn.copy(lean).multiply(this.now.turn);
        bone.matrix.compose(at, turn, ONE.copy(this.size)).premultiply(inverse);
        bone.matrixWorldNeedsUpdate = true;
      });
    }
  }

  dispose(): void {
    this.physics?.leave(this);
    this.skeleton.dispose();
  }
}
