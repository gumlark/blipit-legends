import type { PerspectiveCamera } from "three";

import type { Vec3 } from "../../field/geometry";
import { contactOf } from "../../timeline/contact";
import { sampleRoot } from "../../timeline/sampling";
import type { PlayScript, Shot, ShotKind } from "../../timeline/types";
import { thrownPitch } from "../zone/thrownPitch";
import { Operator } from "./operator";
import { fovFor } from "./shots";

export type CameraMode = "auto" | "free" | ShotKind;

interface View {
  script: PlayScript;
  time: number;
  replaying: boolean;
  /** Seconds since this script or clip came on. */
  elapsed?: number;
  /** The last moment a clip shows. */
  until?: number;
  /** One camera for a whole clip, instead of any other. */
  shot?: Omit<Shot, "t">;
}

/** A clip's own camera, set up for the moment the clip starts. */
const clipShot = ({ script, shot, time, elapsed = time }: View): Shot | null => {
  if (!shot) return null;
  // Rounded, or the start would creep with every frame and look like a new shot.
  const t = Math.round((time - elapsed) * 1000) / 1000;
  const pitch = shot.kind === "plate_zone" && thrownPitch(script);
  const batter = script.actors.find(({ role }) => role === "batter");
  if (!pitch || !batter) return { ...shot, t };
  // The hitter's side of the plate, and how far off it the pitch was, decide the framing.
  return { ...shot, t, focus: sampleRoot(batter, t).at, pitchX: pitch.at(pitch.cross)[0] };
};

const REPLAY_ANGLES: ShotKind[] = ["behind_plate", "infield_action", "infield_high"];
/** Seconds a camera that stays on air takes to come back to the next pitch. */
const RETURN = 1.6;

/** Picture heights a camera on air may swing to its next subject. Any farther, and it is a cut. */
const SHORT_SWING = 1.5;

/** Metres a camera can shift between two pictures and still be the same camera. */
const ONE_CAMERA = 1.5;

/**
 * Nobody holds a long lens perfectly still. A slow wander, as a share of the picture's height, and
 * a breath of zoom. The pitching camera is locked off, so it hardly moves.
 */
const WANDER = { hand: 0.011, locked: 0.0015, breath: 0.012 };
const LOCKED: ReadonlySet<ShotKind> = new Set([
  "center_field",
  "plate_zone",
  "scoreboard",
  "skyline",
]);

const wander = (time: number, seed: number): readonly [x: number, y: number, zoom: number] => [
  Math.sin(time * 0.83 + seed) * 0.6 + Math.sin(time * 1.91 + seed * 2.3) * 0.4,
  Math.sin(time * 0.67 + seed * 1.7) * 0.6 + Math.sin(time * 2.13 + seed) * 0.4,
  Math.sin(time * 0.41 + seed * 0.6),
];

/** The picture a script has on the air at `time`, and when the next one replaces it. */
const scheduled = (script: PlayScript, time: number): { shot: Shot; until: number } => {
  let shot: Shot = script.shots[0] ?? { t: 0, kind: "center_field", subject: null };
  for (const next of script.shots) {
    if (next.t > time) break;
    shot = next;
  }
  return { shot, until: script.shots.find(({ t }) => t > shot.t)?.t ?? Infinity };
};

// Recorded plays timestamp the miss in fiftieths of a second after contact.
// A throw to first alone says nothing about whether it will get away.
const overthrows = new WeakMap<PlayScript, Shot | null>();
const overthrowAtFirst = (script: PlayScript): Shot | null => {
  const { event, hit } = script;
  if (
    event.kind !== "pitch" ||
    !hit?.fielder ||
    hit.fielder.endsWith("F") ||
    !("result" in event) ||
    event.result !== "reached_on_error" ||
    !("recorded" in event)
  )
    return null;
  const play = event.recorded;
  if (!play || typeof play !== "object" || !("steps" in play) || !Array.isArray(play.steps))
    return null;
  const miss = play.steps.find((s) => s.type === "misplayed" && s.how === "throw");
  if (!miss) return null;
  const pass = play.steps.findLast((s) => s.type === "threw" && s.tick <= miss.tick);
  if (pass?.to !== 1 || pass.by !== miss.by || !pass.path) return null;
  if (pass.path.leaves && pass.path.leaves.how !== "outOfPlay") return null;
  return {
    t: contactOf(script) + miss.tick / 50,
    kind: "infield_action",
    subject: "ball",
    includeRunners: true,
  };
};

// Preserve the original operator's lookahead right up to the miss. Ending the
// tracking shot early would change the lens before the ball gets away.
export const onAir = (script: PlayScript, time: number) => {
  const live = scheduled(script, time);
  if (live.shot.kind !== "infield_action" || live.shot.subject !== "ball") return live;
  let wide = overthrows.get(script);
  if (wide === undefined) overthrows.set(script, (wide = overthrowAtFirst(script)));
  return wide && wide.t >= live.shot.t && time >= wide.t ? { shot: wide, until: live.until } : live;
};

/** Cuts between shots and follows smoothly within one. */
export class CameraRig {
  private kind: ShotKind | null = null;
  private place: Vec3 | null = null;
  private aspect = 0;
  private operator: Operator | null = null;
  /** Aim x, y, z and lens angle on screen now. */
  private aim = [0, 1, 0, 30];
  /** How far the aim still is from where it should be, after a jump in what it follows. */
  private drift = [0, 0, 0, 0];
  private returning = 0;
  /** Seconds this camera's operator has been holding it, across plays but not across pauses. */
  private held = 0;
  private last: { script: PlayScript; time: number } | null = null;
  /** For viewers who asked for less motion. */
  steady = false;
  /** Distance to what the shot is about, for focusing the lens. */
  metres = 40;

  constructor(private readonly camera: PerspectiveCamera) {}

  update(view: View, mode: CameraMode, dt: number): void {
    if (mode === "free") return;
    const { script, time, replaying } = view;
    const own = mode === "auto" ? clipShot(view) : null;
    const live = mode === "auto" && !own ? onAir(script, time) : scheduled(script, time);
    const directed = own ?? live.shot;
    // A manual replay normally follows just the ball. Preserve the planned
    // wide on outfield returns and overthrows so the runners stay in view.
    const wideReturn =
      replaying &&
      live.shot.kind === "infield_action" &&
      live.shot.includeRunners === true &&
      "result" in script.event &&
      (script.event.result === "single" ||
        script.event.result === "double" ||
        script.event.result === "reached_on_error");
    // A double can put the play and the slide sound at third while the
    // batter jogs into second. Keep that runner in the manual replay too.
    const slideAtBag =
      replaying &&
      live.shot.kind === "infield_high" &&
      live.shot.subject?.startsWith("runner_") === true &&
      "result" in script.event &&
      script.event.result === "double";
    const directing = own !== null || (mode === "auto" && (!replaying || wideReturn || slideAtBag));
    let { kind } = directed;
    if (mode !== "auto") kind = mode;
    else if (!directing) kind = REPLAY_ANGLES[script.event.seq % REPLAY_ANGLES.length];
    // Someone else's idea of a close-up or a slow push says nothing about this camera.
    const shot: Shot = directing ? directed : { t: directed.t, kind, subject: "ball" };

    const upright = this.camera.aspect < 0.85;
    // A clip ends where it ends, whatever was on the air when.
    const until = own ? (view.until ?? Infinity) : directing ? live.until : Infinity;
    const assignment = {
      script,
      shot,
      until,
      upright,
      fresh: directing,
      again: replaying,
    };
    const handover = !this.operator?.serves(assignment);
    if (!this.operator || handover) this.operator = new Operator(assignment);
    const framing = this.operator.at(time);
    const { position, target } = framing;
    this.metres = Math.hypot(...target.map((v, axis) => v - position[axis]));
    // The loose ball can travel well beyond the first-base line while a runner reaches third.
    const overthrow = shot === overthrows.get(script);
    // Nor does a narrower lens hold a throw from deep left with the runners on a tall phone.
    const widest = shot.includeRunners && upright ? (overthrow ? 106 : 96) : undefined;
    const wanted = [...target, fovFor(framing, this.metres, this.camera.aspect, widest)];

    // The same camera swings round to its next subject; any other is a cut.
    const moved = this.place && Math.hypot(...position.map((v, axis) => v - this.place![axis]));
    // An aspect change invalidates the old lens. Easing from it crops the play
    // for the first frames after rotating a phone or entering fullscreen.
    if (
      this.aspect !== this.camera.aspect ||
      kind !== this.kind ||
      // Cut to the wide immediately. Easing out from the ball loses the runners.
      (handover && overthrow) ||
      moved === null ||
      moved > ONE_CAMERA
    )
      this.returning = 0;
    else if (handover) {
      this.drift = this.aim.map((v, i) => v - wanted[i]);
      const picture =
        2 * Math.tan((Math.max(this.aim[3], wanted[3]) * Math.PI) / 360) * this.metres;
      this.returning = Math.hypot(...this.drift.slice(0, 3)) < SHORT_SWING * picture ? 1 : 0;
    }
    this.kind = kind;
    this.aspect = this.camera.aspect;
    this.place = position;
    this.returning = Math.max(0, this.returning - dt / RETURN);
    const left = this.returning * this.returning * (3 - 2 * this.returning);
    this.aim = wanted.map((v, i) => v + this.drift[i] * left);

    const [x, y, z] = this.aim;
    const loose = LOCKED.has(kind) ? WANDER.locked : WANDER.hand;
    if (this.last?.script !== script || this.last.time !== time) this.held += dt;
    this.last = { script, time };
    const [aside, up, zoom] = this.steady ? [0, 0, 0] : wander(this.held, kind.length);
    const fov = this.aim[3] * (1 + zoom * WANDER.breath * (loose / WANDER.hand));
    const [dx, dz] = [x - position[0], z - position[2]];
    const ground = Math.max(1e-3, Math.hypot(dx, dz));
    // Picture heights, turned into metres where the camera is looking.
    const metres = 2 * Math.tan((fov * Math.PI) / 360) * Math.hypot(ground, y - position[1]);
    this.camera.position.set(...(position as [number, number, number]));
    this.camera.lookAt(
      x - (dz / ground) * aside * loose * metres,
      y + up * loose * metres,
      z + (dx / ground) * aside * loose * metres,
    );
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
