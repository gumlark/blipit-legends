import { groundHeight } from "@blipit/scene3d/field/ground";
import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import type { OwnBody } from "@blipit/scene3d/renderer/eyes/person";
import type {
  Character,
  CharacterLibrary,
  CharacterSpec,
  TeamLook,
} from "@blipit/scene3d/renderer/types";
import { capOverHair, headAt } from "@blipit/scene3d/timeline/headgear";
import {
  bottomHand,
  lookAhead,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { softGive } from "@blipit/scene3d/timeline/softGive";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { Object3D, PerspectiveCamera } from "three";
import { Frustum, Matrix4, Sphere, Vector3 } from "three";

import { isPenCatcher } from "../../timeline/bullpen";
import { faceFor } from "../../timeline/moods";
import type { PlayScript } from "../../timeline/playScript";
import { Laundry } from "./dirt";
import { personId } from "./rosters";
import { Shirts } from "./shirts";

interface Entry {
  character: Character;
  usedAt: number;
  hair: Hanging;
}

/** Two cameras may ask for somebody at one moment. If he is close to either, his hair swings. */
interface Hanging {
  /** The moment that this is about, and the last one at which it swung. */
  at: number;
  swung: number;
  /** How far away he was when his hair hung still, or null if it swung: now, and a moment ago. */
  still: number | null;
  before: number | null;
}

/** Enough for both sides, runners, umpires and a reliever, with headgear variants kept warm. */
const KEEP = 44;
/** Milliseconds of every picture for hair that is still growing. */
const TENDING = 3;
/** The clock waits this early in a script until its whole cast is built. */
export const SETTING_UP = 0.25;
/** Metres, through the reference lens, within which a face is large enough to read. */
const FACES_WITHIN = 16;
/**
 * Metres, through the same lens, within which hair swings. Further away it moves a pixel or two,
 * and costs as much as close by.
 */
export const HAIR_WITHIN = 24;
/** Metres from the lens within which a belly is seen to move. */
const SOFT_WITHIN = 30;
const STILL = [0, 0, 0] as const;
/** Stops it from starting and stopping all the time on somebody at just that distance. */
const STICKINESS = 1.12;
/** Between two pictures nobody comes closer by a larger share than this, except in a cut. */
const NO_CUT = 1.2;
/** Half-angle tangent of the 50° lens that detail distances are measured with. */
const REFERENCE_LENS = Math.tan((25 * Math.PI) / 180);

type Head = ReturnType<typeof headAt>;
const keyOf = (track: ActorTrack, head: Head): string => {
  const { glove, earFlap } = track.equipment;
  // The glove is built onto one hand. Without one, either hand is the same person.
  const gloved = glove !== "none" && track.throws;
  const player = track.playerId ?? track.role;
  return [track.team ?? "ump", player, head, glove, earFlap, gloved].join(":");
};

/** Everything he has on his head in this play, one after the other, as separate characters. */
const headsOf = (track: ActorTrack): Head[] => {
  const { head } = track.equipment;
  return track.headgear ? [head, head === "mask" ? "shell" : "none"] : [head];
};

/** The umpires of a game, as `CharacterSpec` ids. They always work together. */
const crewOf = ({ event }: PlayScript): string[] =>
  Object.values(event.before.umpires ?? {}).map(({ id }) => `ump:${id}`);

/** Metres a second over the ground, measured across a moment so that it changes smoothly. */
const PACE_SECONDS = 0.2;
export const paceOf = (track: ActorTrack, time: number): number => {
  const [from, to] = [-0.5, 0.5].map((k) => sampleRoot(track, time + k * PACE_SECONDS).at);
  return Math.hypot(to[0] - from[0], to[1] - from[1]) / PACE_SECONDS;
};

/** Turns actor tracks into posed characters, reusing one character per player and outfit. */
export class ActorPool {
  private readonly entries = new Map<string, Entry>();
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly sphere = new Sphere(new Vector3(), 2.2);
  /** Wherever a slide or a dive may have carried somebody from their spot on the path. */
  private readonly reach = new Sphere(new Vector3(), 7);
  private frameNumber = 0;
  /** Where everyone is at one moment, which two cameras may ask for in the same frame. */
  private readonly sampled = new Map<ActorTrack, ReturnType<typeof sampleActor>>();
  private sampledAt = NaN;
  private current: PlayScript | null = null;
  private earlier: PlayScript | null = null;
  /** Kept out of sight until the end: shaders go when the last person wearing them does. */
  private extras: Character[] = [];

  constructor(
    private readonly root: Object3D,
    private readonly library: CharacterLibrary,
    private readonly looks: readonly [TeamLook, TeamLook],
    private readonly laundry = new Laundry(),
    private readonly shirts = new Shirts(),
  ) {}

  private specFor(track: ActorTrack, script: PlayScript, head: Head): CharacterSpec {
    const { team, playerId, equipment, throws } = track;
    const own = playerId ?? track.role;
    const grounds = track.role.startsWith("crew_");
    const id =
      team === null
        ? `${grounds ? "crew" : "ump"}:${own}`
        : personId(script.event.before, team, own);
    const staff = track.role.startsWith("coach_") || isPenCatcher(track.role);
    return {
      id,
      physique: track.physique,
      ...(team === null && !grounds && { crew: crewOf(script) }),
      kind: grounds ? "crew" : team === null ? "umpire" : staff ? "coach" : "player",
      look: grounds ? this.looks[1] : team === null ? null : this.looks[team],
      ...this.shirts.wornBy(track, script),
      head,
      earFlap: equipment.earFlap,
      glove: equipment.glove,
      throws,
      catcherGear: equipment.glove === "mitt",
    };
  }

  private entryFor(track: ActorTrack, script: PlayScript, head: Head): Entry {
    const key = keyOf(track, head);
    let entry = this.entries.get(key);
    if (!entry) {
      // New people count as just used: otherwise the first to go would be whoever was built last.
      const character = this.library.create(this.specFor(track, script, head));
      const hair = { at: NaN, swung: NaN, still: Infinity, before: Infinity };
      entry = { character, usedAt: this.frameNumber, hair };
      entry.character.object.name = `actor:${key}`;
      this.root.add(entry.character.object);
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Puts one of each kind of person in the scene while their materials are being prepared. */
  async rehearse(prepare: () => Promise<void>): Promise<void> {
    this.extras = (["cap", "helmet", "mask"] as const).map((head) =>
      this.library.create({
        id: `rehearsal:${head}`,
        passing: true,
        // Otherwise the first player with hair or a beard of his choice would stop the picture.
        features: head === "cap" ? { hair: "buzz", beard: "short" } : undefined,
        kind: head === "mask" ? "umpire" : "player",
        look: head === "mask" ? null : this.looks[head === "cap" ? 0 : 1],
        jerseyName: "",
        jerseyNumber: "0",
        head,
        glove: head === "cap" ? "field" : "none",
        throws: "R",
        catcherGear: false,
      }),
    );
    for (const extra of this.extras) {
      // A bat in hand is drawn differently from anything people wear.
      extra.setBat([0, 1, 0]);
      this.root.add(extra.object);
    }
    try {
      await prepare();
    } finally {
      for (const { object } of this.extras) this.root.remove(object);
    }
  }

  /** Takes out one person who can have their own face now, as long as nobody sees it happen. */
  private refresh(): void {
    for (const [key, { character }] of this.entries) {
      if (character.object.visible || !character.outdated?.()) continue;
      this.root.remove(character.object);
      character.dispose();
      this.entries.delete(key);
      return;
    }
  }

  /** Builds at most one missing character, so a new cast never stalls a frame. */
  prepare(script: PlayScript): boolean {
    this.refresh();
    // Whoever is never seen in this play needs no body, and no face that somebody else could have.
    for (const track of script.actors) {
      if (track.visible[1] <= 0) continue;
      const head = headsOf(track).find((worn) => !this.entries.has(keyOf(track, worn)));
      if (!head) continue;
      this.entryFor(track, script, head).character.object.visible = false;
      return true;
    }
    return false;
  }

  /**
   * `own` is whoever the camera looks out of, whose head or whole body would be in the way.
   * `smaller` is how many times smaller than the viewer's this camera's picture is.
   */
  update(
    script: PlayScript,
    time: number,
    camera: PerspectiveCamera,
    { own = null, smaller = 1 }: { own?: OwnBody | null; smaller?: number } = {},
  ): void {
    this.frameNumber++;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    let opens = false;
    if (script !== this.current) {
      // A replay of an old play has no use for how the newest one went.
      const follows = this.current && this.current.event.seq < script.event.seq;
      this.earlier = follows ? this.current : null;
      opens = this.earlier !== null;
      this.current = script;
      this.laundry.watch(script);
    }
    if (time !== this.sampledAt) this.sampled.clear();
    this.sampledAt = time;
    const surroundings = { ball: sampleBall(script, time), earlier: this.earlier };
    for (const track of script.actors) {
      if (time < track.visible[0] || time > track.visible[1]) continue;
      // As a play opens, people still being built join over the next frames instead of all in one.
      const lifted = capOverHair(track, time);
      const head = lifted ? "cap" : headAt(track, time);
      if (time < SETTING_UP && !this.entries.has(keyOf(track, head))) continue;
      let entry = this.entryFor(track, script, head);
      if (lifted && !entry.character.setCapLifted) entry = this.entryFor(track, script, "none");
      entry.usedAt = this.frameNumber;
      if (head === "cap") entry.character.setCapLifted?.(lifted);
      entry.character.setHeadless?.(track === own?.track);
      entry.character.setDirt?.(this.laundry.dirtOf(script, track, time));
      const distance = this.place(entry, track, { time, opens }, camera, smaller);
      if (entry.character.setGive)
        entry.character.setGive(distance < SOFT_WITHIN ? softGive(track, time) : STILL);
      if (distance < FACES_WITHIN && track !== own?.track)
        entry.character.setFace?.(faceFor(script, track, time, surroundings));
      if (own?.unseen && track === own.track) entry.character.object.visible = false;
    }
    for (const { character, usedAt } of this.entries.values())
      if (usedAt !== this.frameNumber) character.object.visible = false;
    if (this.entries.size > this.keep(script)) this.evict(script);
    this.library.moveHair?.(time);
    this.library.tend?.(TENDING);
  }

  /** Returns how far away the person appears to be; infinitely far when out of the picture. */
  private place(
    entry: Entry,
    track: ActorTrack,
    { time, opens }: { time: number; opens: boolean },
    camera: PerspectiveCamera,
    smaller: number,
  ): number {
    const { character, hair } = entry;
    const { object } = character;
    // Posing a body is the costly part, so nobody far outside the picture gets that far.
    const [near, far] = sampleRoot(track, time).at;
    this.reach.center.set(near, 1, far);
    object.visible = this.frustum.intersectsSphere(this.reach);
    if (!object.visible) return Infinity;
    const sample = this.sampled.get(track) ?? sampleActor(track, time);
    this.sampled.set(track, sample);
    lookAhead(track, time);
    const { root, scale, pose, hasBat, onBall, grip } = sample;
    const ground = groundHeight(...root.at);
    object.position.set(root.at[0], ground, root.at[1]);
    object.rotation.y = root.yaw;
    object.scale.setScalar(scale);
    // A slide carries the body metres from its root, in the direction the player faces.
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    this.sphere.center.set(x, ground + 1, z);
    object.visible = this.frustum.intersectsSphere(this.sphere);
    if (!object.visible) return Infinity;
    // A long lens brings people close: what matters is how large they are in the picture.
    const zoom = Math.tan((camera.fov * Math.PI) / 360) / REFERENCE_LENS;
    const distance = camera.position.distanceTo(this.sphere.center) * zoom * smaller;
    character.setDistance(distance);
    character.applyPose(solvePose(pose, REST_SKELETON));
    const carry = {
      time,
      pace: hasBat ? paceOf(track, time) : 0,
      opens,
      ...(track.drill && { drill: true }),
    };
    character.setBat(hasBat ? pose.batDir : null, bottomHand(track), carry);
    if (hair.at !== time) [hair.at, hair.before] = [time, hair.still];
    const { before } = hair;
    if (distance < HAIR_WITHIN * (before === null ? STICKINESS : 1)) {
      const hung = before !== null && hair.swung !== time;
      character.swing?.(carry, hung && before < distance * NO_CUT);
      hair.swung = time;
      hair.still = null;
    } else if (hair.swung !== time) {
      character.hangHair?.(carry);
      hair.still = distance;
    }
    character.setBall?.(track.throws === "R" ? "r" : "l", onBall, grip);
    return distance;
  }

  /** Whoever is in the bullpens comes on top of everybody else. */
  private keep(script: PlayScript): number {
    return KEEP + script.actors.filter(({ role }) => role.startsWith("pen_")).length;
  }

  /** Lets the longest unused go, but never anyone in this play: the clock waits for its cast. */
  private evict(script: PlayScript): void {
    const cast = new Set(
      script.actors.flatMap((track) => headsOf(track).map((head) => keyOf(track, head))),
    );
    const old = [...this.entries]
      .filter(([key]) => !cast.has(key))
      .sort((a, b) => a[1].usedAt - b[1].usedAt);
    for (const [key, entry] of old.slice(0, this.entries.size - this.keep(script))) {
      this.root.remove(entry.character.object);
      entry.character.dispose();
      this.entries.delete(key);
    }
  }

  dispose(): void {
    for (const extra of this.extras) extra.dispose();
    this.extras = [];
    for (const { character } of this.entries.values()) {
      this.root.remove(character.object);
      character.dispose();
    }
    this.entries.clear();
    this.sampled.clear();
  }
}
