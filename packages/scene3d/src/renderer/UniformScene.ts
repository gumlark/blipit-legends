import type { CatcherMask, PlayerLook, TeamColors } from "@blipit/league";
import {
  ACESFilmicToneMapping,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";

import { armShift, REST_SKELETON, sampleMotion, shiftArms, solvePose } from "../motion";
import { REFERENCE_HEIGHT, shapeOf } from "../motion/physique";
import type { BodyPose } from "../motion/types";
import { bringPhysics } from "../physics/loadRapier";
import { loadCharacterLibrary } from "./characters";
import { Casting } from "./characters/casting";
import type { Character, CharacterLibrary, DrawLogos, TeamLook } from "./types";

export interface UniformTeam {
  colors: TeamColors;
  /** A player can try either jersey. The team view can also compare both. */
  site?: "home" | "road" | "both";
  abbreviation: string;
  /** What the logo is drawn from. */
  logo: NonNullable<TeamLook["logo"]>;
}

/** Somebody who wears the uniform. */
export interface UniformPlayer {
  id: string;
  /** On the back. */
  lastName: string;
  number: string;
  /** Saved with the player. Without it, it comes from the id. */
  look?: PlayerLook;
  /** What they are shown with: a glove, a catcher's or a first baseman's mitt, or a bat. */
  holds: "glove" | "mitt" | "first" | "bat";
  /** The throwing arm, or the side they bat from. */
  side: "L" | "R";
  /** Without the cap or helmet. */
  bareheaded?: boolean;
  /** A catcher's mask, instead of the cap. */
  mask?: CatcherMask;
}
const MASKS = { classic: "mask", hockey: "hockey" } as const;

/** Stand in while a team has no players of its own. */
export const SAMPLE_PLAYERS: readonly UniformPlayer[] = [
  { id: "uniform-2", lastName: "Blipit", number: "24", holds: "glove", side: "R" },
  { id: "uniform-6", lastName: "Blipit", number: "24", holds: "bat", side: "R" },
];

/** Metres to the side, and which way someone faces in radians. */
const PLACES = {
  alone: [{ x: 0, yaw: 0.2 }],
  pair: [
    { x: -0.62, yaw: 0.25 },
    { x: 0.62, yaw: -0.25 },
  ],
} as const;
/** What one player's picture is about, like their face while a face is picked. */
export type UniformShot = "whole" | "waist" | "face" | "hair" | "legs" | "hands";

/** How high to look and how much height to show, in metres, for somebody of average height. */
const SHOTS: Record<UniformShot, { at: number; tall: number; wide: number; yaw?: number }> = {
  whole: { at: 0.98, tall: 2.2, wide: 1.2 },
  waist: { at: 1.42, tall: 1.15, wide: 1 },
  face: { at: 1.695, tall: 0.44, wide: 0.34 },
  // From the side, for what grows below the cap behind him, with room for a long beard.
  hair: { at: 1.62, tall: 0.6, wide: 0.5, yaw: 0.75 },
  legs: { at: 0.42, tall: 1.05, wide: 0.7 },
  hands: { at: 1.05, tall: 1.25, wide: 1 },
};
const FIELD_OF_VIEW = 20;
/** Metres away, for the simpler models. */
const MIDDLING = 14;
/** Metres of height in the picture for every metre of distance. */
const VIEW = 2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
/** Seconds, and the longest that hair misses while the picture stands still. */
const FRAME = 1 / 60;
const LONGEST = 1 / 15;
/** Milliseconds after which nobody waits any longer for hair to come to rest. */
const SWINGS_ON = 2500;
/** A device that takes this many milliseconds for one picture shows no movement, only the end. */
const TOO_SLOW = 200;
/** Radians a second. Faster than a finger, but a tap on a button turns somebody, not a jump. */
const TURNS = 9;
/** A small picture of somebody's head: cap, beard and the hair behind the neck. */
const PHOTO = { at: 1.665, tall: 0.44, yaw: 0.5, width: 176, height: 152 };
/** Two, so that somebody with a beard and somebody without mostly stay ready to draw. */
const SITTERS_KEPT = 2;
const SKY = "#a9c3d6";
const GRASS = "#5d8344";

const facesOf = (players: readonly UniformPlayer[]): string[] => {
  const casting = new Casting();
  for (const { id, look } of players) if (look) casting.remember(id, look);
  return players.map(({ id }) => casting.lookOf({ id, kind: "player" }).face);
};

/** How much farther out the gloved hand hangs than in a game, metres. Mitts are thicker. */
const GLOVE_ASIDE = { none: 0, field: 0.043, mitt: 0.05, first: 0.042 };

/**
 * At rest a glove leans on the thigh, and its edge sinks into loose pants. Nobody sees that in a
 * game, but here somebody stands alone and turns. Only just enough: farther out looks like a pose.
 */
const gloveAside = (pose: BodyPose, wears: keyof typeof GLOVE_ASIDE, throws: "L" | "R") => {
  const [x, y, z] = throws === "R" ? pose.handL : pose.handR;
  const aside = GLOVE_ASIDE[wears];
  return throws === "R"
    ? { ...pose, handL: [x + aside, y, z] as const }
    : { ...pose, handR: [x - aside, y, z] as const };
};

/** One player at home, or two in a team's home and road uniforms. Draws only when something changed, to spare the battery. */
export class UniformScene {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 100);
  /** For small pictures of players who aren't in the big one. */
  private readonly studio = {
    scene: new Scene(),
    camera: new PerspectiveCamera(FIELD_OF_VIEW, PHOTO.width / PHOTO.height, 0.1, 100),
  };
  /**
   * The last people photographed, out of sight. Once nobody wears a material, how to draw it is
   * forgotten, and working that out again takes most of a photo's time.
   */
  private readonly sitters: Character[] = [];
  private isClosed = false;
  private readonly stands = [new Group(), new Group()] as const;
  private cast: Character[] = [];
  private places: readonly { x: number; yaw: number }[] = PLACES.pair;
  /** Counts what was asked for, so that a face that arrives late can't bring back somebody else. */
  private asked = 0;
  private turned = 0;
  private shot: UniformShot | undefined;
  private frame = 0;
  /** What time it is for hair, which stands still while nobody turns. */
  private clock = 0;
  private drawnAt = 0;
  /** Until when hair may swing on. */
  private restless = 0;
  /** Whether the last picture was one of a movement. */
  private isMoving = false;
  /** How far they are on their way to `turned`. */
  private shown = 0;

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly library: CharacterLibrary,
  ) {
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 12, 45);
    const sun = new DirectionalLight("#fff2dc", 2.6);
    sun.position.set(3, 7, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 21 });
    // Cloth and caps shaded themselves in stripes, as wide as the points of the shadow's map (6 mm).
    sun.shadow.bias = -0.004 / 20;
    sun.shadow.normalBias = 0.011;
    const grass = new Mesh(new CircleGeometry(60, 48), new MeshStandardMaterial({ color: GRASS }));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(new HemisphereLight("#fff4e6", "#857864", 2.1), sun, grass, ...this.stands);
    // Without shadows and with more light from below, or the cap's brim hides the eyes.
    const lamp = new DirectionalLight("#fff2dc", 2.4);
    lamp.position.set(1.5, 3, 6);
    this.studio.scene.background = new Color(SKY);
    this.studio.scene.add(new HemisphereLight("#fff4e6", "#8f8470", 2), lamp);
  }

  static async create(
    canvas: HTMLCanvasElement,
    baseUrl: string,
    signal: AbortSignal,
    drawLogos: DrawLogos,
    players: readonly UniformPlayer[] = SAMPLE_PLAYERS,
  ): Promise<UniformScene> {
    let scene: UniformScene | null = null;
    const library = await loadCharacterLibrary({
      quality: "medium",
      baseUrl,
      signal,
      drawLogos,
      onLogo: () => scene?.draw(),
      faces: facesOf(players),
    });
    try {
      signal.throwIfAborted();
      const opened = new UniformScene(new WebGLRenderer({ canvas, antialias: true }), library);
      scene = opened;
      void bringPhysics(library).then(() => {
        if (opened.isClosed) return;
        opened.stand();
        opened.draw();
      });
      return opened;
    } catch (error) {
      library.dispose();
      throw error;
    }
  }

  /** Resolves once they are in the picture. Until then, whoever was there stays, unless they were cleared. */
  async dress(
    { colors, abbreviation, logo, site }: UniformTeam,
    players: readonly UniformPlayer[] = SAMPLE_PLAYERS,
  ): Promise<void> {
    const asked = ++this.asked;
    if (site && site !== "both" && players.length === 2)
      players = [players[site === "home" ? 0 : 1]];
    await this.library.welcome(players);
    if (asked !== this.asked) return;
    this.cast.forEach((character) => character.dispose());
    this.places = players.length === 1 ? PLACES.alone : PLACES.pair;
    this.cast = players.map(({ id, lastName, number, look, holds, side, bareheaded, mask }, i) => {
      const bats = holds === "bat";
      const physique = shapeOf(look ?? { height: REFERENCE_HEIGHT, bulk: 0, softness: 0 });
      const glove = bats ? "none" : holds === "glove" ? "field" : holds;
      const character = this.library.create({
        id,
        kind: "player",
        physique,
        look: { ...colors, home: site !== "road" && i === 0, abbreviation, logo },
        jerseyName: lastName,
        jerseyNumber: number,
        head: mask ? MASKS[mask] : bareheaded ? "none" : bats ? "helmet" : "cap",
        earFlap: side === "L" ? "r" : "l",
        glove,
        throws: side,
        catcherGear: holds === "mitt",
      });
      const rest = sampleMotion(bats ? "bat_rest" : "stand", 0, { side, style: 0.5 });
      // The editor samples a recording directly, outside the live actor's clearance pass.
      const pose = bats
        ? rest
        : gloveAside(
            shiftArms(rest, armShift(rest, { build: physique, glove, throws: side })),
            glove,
            side,
          );
      character.setDistance(4);
      this.library.tend?.(Infinity);
      character.applyPose(solvePose(pose, REST_SKELETON));
      character.setBat(pose.batDir);
      this.stands[i].position.x = this.places[i].x;
      this.stands[i].add(character.object);
      return character;
    });
    this.stand();
    this.aim();
    this.draw();
  }

  /**
   * A small picture of one player's head, with their own hair, in the team's cap. Null if their
   * own face didn't load, or the scene was closed in the meantime.
   */
  async photograph(
    { colors, abbreviation, logo }: UniformTeam,
    { id, look }: UniformPlayer,
  ): Promise<string | null> {
    await this.library.welcome([{ id, look }]);
    const { renderer, studio } = this;
    const { width, height, at, tall, yaw } = PHOTO;
    const canvas = renderer.domElement;
    const ratio = renderer.getPixelRatio();
    const print = document.createElement("canvas").getContext("2d");
    if (this.isClosed || !print) return null;
    const physique = shapeOf(look ?? { height: REFERENCE_HEIGHT, bulk: 0, softness: 0 });
    const character = this.library.create({
      id,
      kind: "player",
      physique,
      look: { ...colors, home: true, abbreviation, logo },
      jerseyName: "",
      jerseyNumber: "",
      head: "cap",
      glove: "none",
      throws: "R",
      catcherGear: false,
    });
    // Their own face didn't load, and nobody wants somebody else's.
    if (character.outdated) {
      character.dispose();
      return null;
    }
    // Nobody may have worn this cap yet, and the photo is there to stay.
    await this.library.logosDrawn?.();
    if (this.isClosed) return null;
    // At this size nobody sees single hairs, and those take long to grow.
    character.setDistance(MIDDLING);
    character.applyPose(solvePose(sampleMotion("stand", 0, { side: "R", style: 0.5 }), REST_SKELETON)); // prettier-ignore
    character.object.rotation.y = yaw;
    for (const time of [0, FRAME]) {
      character.swing?.({ time, pace: 0 });
      this.library.moveHair?.(time);
    }
    studio.scene.add(character.object);
    studio.camera.position.set(0, at * character.scale, (tall * character.scale) / VIEW);
    studio.camera.lookAt(0, at * character.scale, 0);
    // It is drawn in a corner of the big picture, which is drawn again before anybody sees it. On a
    // phone the list hides the big picture, which has no size then.
    if (canvas.width < width || canvas.height < height)
      renderer.setSize(width / ratio, height / ratio, false);
    renderer.setScissorTest(true);
    for (const set of ["setViewport", "setScissor"] as const)
      renderer[set](0, 0, width / ratio, height / ratio);
    renderer.render(studio.scene, studio.camera);
    print.canvas.width = width;
    print.canvas.height = height;
    print.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvas.width / ratio, canvas.height / ratio);
    renderer.render(this.scene, this.camera);
    character.object.removeFromParent();
    this.sitters.push(character);
    if (this.sitters.length > SITTERS_KEPT) this.sitters.shift()?.dispose();
    this.library.rest?.();
    return print.canvas.toDataURL("image/webp", 0.85);
  }

  /** Leaves the field empty until somebody else is dressed, which can take a while. */
  clear(): void {
    // Whoever is still on the way isn't wanted any more.
    this.asked++;
    for (const { object } of this.cast) object.visible = false;
    this.draw();
  }

  /** Turns everybody on the spot, in radians. */
  turn(angle: number): void {
    if (angle === this.turned) return;
    this.turned = angle;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) this.stand();
    else this.restless = performance.now() + SWINGS_ON;
    this.draw();
  }

  /** Moves the camera to one part of a player who is alone. Without a shot, it fits the picture. */
  frameOn(shot: UniformShot | undefined): void {
    if (shot === this.shot) return;
    this.shot = shot;
    this.stand();
    this.aim();
    this.draw();
  }

  /** Optical zoom around the selected shot. Reframing and resizing retain the lens. */
  zoom(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0 || factor === this.camera.zoom) return;
    this.camera.zoom = factor;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  resize(width: number, height: number): void {
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.aim();
    this.draw();
  }

  /** Far enough back for everybody to fit, whatever the shape of the picture. */
  private aim(): void {
    const { camera } = this;
    const { aspect } = camera;
    if (this.shot && this.places.length === 1) {
      const { at, tall, wide } = SHOTS[this.shot];
      // Keep a common reference for shorter builds. Above it, back up and raise
      // the frame together so the cap and cleats still fit as the player turns.
      const size = this.cast[0]?.scale ?? 1;
      const scale = this.shot === "whole" ? Math.max(1, size) : size;
      const height = at * scale;
      camera.position.set(0, height, (Math.max(tall, wide / aspect) * scale) / VIEW);
      camera.lookAt(0, height, 0);
    } else if (this.places.length > 1) {
      camera.position.set(0, 1.35, Math.max(5.9, 6.6 / aspect));
      camera.lookAt(0, 0.98, 0);
    } else if (aspect < 0.95) {
      camera.position.set(0, 1.3, Math.max(2.25, 1.3 / aspect) / VIEW);
      camera.lookAt(0, 1, 0);
    } else {
      // Wide pictures have room for a face, or for the shoes, but not for both.
      camera.position.set(0, 1.5, 1.4 / VIEW);
      camera.lookAt(0, 1.38, 0);
    }
    camera.updateProjectionMatrix();
  }

  private place(): void {
    const aside = this.places.length === 1 && this.shot ? (SHOTS[this.shot].yaw ?? 0) : 0;
    this.places.forEach(({ yaw }, i) => (this.stands[i].rotation.y = yaw + aside + this.shown));
  }

  /** Everybody stands there at once, with hair that hangs still. */
  private stand(): void {
    this.shown = this.turned;
    this.restless = 0;
    this.place();
    // After a long gap hair starts anew.
    for (const later of [1, FRAME]) this.swing(later);
  }

  /** Whether anybody's hair still moves. */
  private swing(seconds: number): boolean {
    this.clock += seconds;
    const carry = { time: this.clock, pace: 0 };
    const swinging = this.cast.map((character) => character.swing?.(carry)).includes(true);
    return this.library.moveHair?.(this.clock) || swinging;
  }

  /** Turns everybody further, and says whether there is more to come. */
  private turnOn(now: number): boolean {
    const passed = Math.min(LONGEST, Math.max(FRAME / 2, (now - this.drawnAt) / 1000));
    const left = this.turned - this.shown;
    this.shown += Math.sign(left) * Math.min(Math.abs(left), TURNS * passed);
    this.place();
    return this.swing(passed) || this.shown !== this.turned;
  }

  private draw(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      if (this.isMoving && now - this.drawnAt > TOO_SLOW) this.stand();
      const moves = now < this.restless && this.turnOn(now);
      this.isMoving = moves;
      this.drawnAt = now;
      // Too slow a device, or a tab that was out of sight.
      if (!moves && this.shown !== this.turned) this.stand();
      this.renderer.render(this.scene, this.camera);
      if (moves) this.draw();
    });
  }

  dispose(): void {
    this.isClosed = true;
    this.asked++;
    cancelAnimationFrame(this.frame);
    for (const sitter of this.sitters.splice(0)) sitter.dispose();
    this.library.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
