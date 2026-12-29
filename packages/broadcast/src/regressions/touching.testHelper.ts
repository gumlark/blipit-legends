import { gateSteps } from "@blipit/scene3d/field/bullpen";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import {
  BAG_HALF,
  bagInset,
  BALL_RADIUS,
  BASES,
  FENCE_HEIGHT,
  fenceDistance,
} from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { BAT, GRIP, handPoint } from "@blipit/scene3d/motion/skeleton";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import {
  bottomHand,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { PerspectiveCamera, Vector3 } from "three";

import type { PlayScript } from "../timeline/playScript";
import { isShown, jointsOf, segmentAt } from "./games.testHelper";

/**
 * Finds the moments at which people, ball, bat, bases, ground or fence are inside each other. A
 * body is a set of rounded sticks between its joints as they are drawn, a little thinner than the
 * clothes, so what overlaps here overlaps in the picture.
 */
export interface Stick {
  part: string;
  a: Vec3;
  b: Vec3;
  r: number;
}
export interface Touch {
  kind: "people" | "ball" | "bat" | "ground" | "base" | "fence";
  who: string;
  /** Parts and what they were doing. */
  parts: string;
  motions: string;
  seq: number;
  from: number;
  seconds: number;
  deepest: number;
  /** When it is deepest. */
  at: number;
  /** Largest size in the television picture, in lines of a 1080 line screen; 0 out of view. */
  seen: number;
  last: number;
}

/** The middles of the two gates in the outfield fence. */
const GATES = ([0, 1] as const).map((team) => {
  const { inside, outside } = gateSteps(team);
  return [(inside[0] + outside[0]) / 2, (inside[1] + outside[1]) / 2] as const;
});

const LIMBS = [
  ["thigh", "calf", "thigh", 0.066],
  ["calf", "foot", "shin", 0.047],
  ["foot", "ball", "foot", 0.032],
  ["upperarm", "lowerarm", "upper arm", 0.042],
  ["lowerarm", "hand", "forearm", 0.034],
] as const;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** Metres between two sticks' middles, and where that is. */
const between = (p: Stick, q: Stick): { gap: number; at: Vec3 } => {
  const d1 = sub(p.b, p.a);
  const d2 = sub(q.b, q.a);
  const r = sub(p.a, q.a);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s = 0;
  let t = 0;
  if (a < 1e-9) t = e < 1e-9 ? 0 : clamp(f / e);
  else {
    const c = dot(d1, r);
    if (e < 1e-9) s = clamp(-c / a);
    else {
      const b = dot(d1, d2);
      const den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0 || t > 1) {
        t = clamp(t);
        s = clamp((b * t - c) / a);
      }
    }
  }
  const x = along(p.a, p.b, s);
  const y = along(q.a, q.b, t);
  return { gap: Math.hypot(...sub(x, y)), at: along(x, y, 0.5) };
};

interface Body {
  sticks: Stick[];
  bat: Stick | null;
}
const bodyOf = (track: ActorTrack, t: number): Body => {
  const { root, scale, pose, hasBat } = sampleActor(track, t);
  const j = jointsOf(pose);
  const w = (p: Vec3): Vec3 => toWorld(root, scale, p);
  const { heavy = 0 } = track.physique;
  const wide = 1 + 0.15 * Math.max(0, heavy);
  const sticks: Stick[] = LIMBS.flatMap(([from, to, part, r]) =>
    (["l", "r"] as const).map((side) => ({
      part,
      a: w(j[`${from}_${side}`]),
      b: w(j[`${to}_${side}`]),
      r: r * wide,
    })),
  );
  for (const side of ["l", "r"] as const) {
    const dir = side === "l" ? pose.handDirL : pose.handDirR;
    const wrist = j[`hand_${side}`];
    const gloved = track.equipment.glove !== "none" && (side === "l") === (track.throws === "R");
    sticks.push({
      part: gloved ? "glove" : "hand",
      a: w(wrist),
      b: w([wrist[0] + dir[0] * 0.13, wrist[1] + dir[1] * 0.13, wrist[2] + dir[2] * 0.13]),
      r: gloved ? 0.05 : 0.025,
    });
  }
  const mid = (a: Vec3, b: Vec3): Vec3 => along(a, b, 0.5);
  const hips = mid(j.thigh_l, j.thigh_r);
  sticks.push(
    {
      part: "hips",
      a: w(along(hips, j.thigh_l, 0.4)),
      b: w(along(hips, j.thigh_r, 0.4)),
      r: 0.1 * wide,
    },
    { part: "trunk", a: w(j.pelvis), b: w(j.spine_03), r: 0.105 * wide },
    {
      part: "head",
      a: w(along(j.head, j.neck_01, -0.4)),
      b: w(along(j.head, j.neck_01, -0.9)),
      r: 0.085,
    },
  );
  let bat: Stick | null = null;
  if (hasBat && pose.batDir) {
    const long = Math.hypot(...pose.batDir);
    const dir = pose.batDir.map((v) => v / long) as unknown as Vec3;
    const side = bottomHand(track);
    const grip = handPoint(
      side,
      {
        wrist: j[`hand_${side}`],
        dir: side === "l" ? pose.handDirL : pose.handDirR,
        palm: side === "l" ? pose.palmL : pose.palmR,
      },
      GRIP,
    );
    bat = {
      part: "bat",
      a: w(grip),
      b: w(grip.map((v, i) => v + dir[i] * BAT.barrelEnd) as unknown as Vec3),
      r: 0.02,
    };
  }
  return { sticks, bat };
};

/** Metres of overlap that count: less is cloth against cloth. */
const LEAST = { people: 0.02, ball: 0.015, bat: 0.015, ground: 0.035, base: 0.03, fence: 0.03 };
const NEAR = 2.3;
const BAG_TOP = 0.064;

const camera = new PerspectiveCamera(30, 16 / 9, 0.3, 900);

export const touchesIn = (script: PlayScript, step = 1 / 15): Touch[] => {
  const open = new Map<string, Touch>();
  const done: Touch[] = [];
  const rig = new CameraRig(camera);
  const seenAt = (p: Vec3, depth: number): number => {
    const v = new Vector3(...p);
    const far = v.distanceTo(camera.position);
    v.project(camera);
    if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) return 0;
    return ((depth / far / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1080) | 0;
  };
  for (let t = 0; t < script.duration; t += step) {
    rig.update({ script, time: t, replaying: false }, "auto", step);
    camera.updateMatrixWorld();
    const seq = script.event.seq;
    const report = (
      kind: Touch["kind"],
      who: string,
      parts: string,
      motions: string,
      depth: number,
      at: Vec3,
    ): void => {
      if (depth < LEAST[kind]) return;
      const key = `${kind}|${who}|${parts}`;
      const seen = seenAt(at, depth);
      const known = open.get(key);
      if (known && t - known.last < (who.includes("bench") ? 2.5 : 0.2)) {
        // More than one end of a limb can be in there at once.
        if (t > known.last) known.seconds += step;
        known.last = t;
        known.seen = Math.max(known.seen, seen);
        if (depth > known.deepest) Object.assign(known, { deepest: depth, at: t, motions });
        return;
      }
      if (known) done.push(known);
      open.set(key, {
        kind,
        who,
        parts,
        motions,
        seq,
        from: t,
        seconds: step,
        deepest: depth,
        at: t,
        seen,
        last: t,
      });
    };
    const there = script.actors.filter((track) => isShown(track, t));
    const roots = there.map((track) => sampleRoot(track, t).at);
    const ball = sampleBall(script, t);
    const part = script.ball.find((s) => t >= s.t0 && t < s.t1);
    const loose = ball && part && part.kind !== "held";
    const bodies = new Map<number, Body>();
    const body = (i: number): Body => {
      let known = bodies.get(i);
      if (!known) bodies.set(i, (known = bodyOf(there[i], t)));
      return known;
    };
    const does = (i: number): string => segmentAt(there[i], t).motion;
    there.forEach((one, i) => {
      const bench = /bench/.test(one.role);
      for (let k = i + 1; k < there.length; k++) {
        const apart = Math.hypot(roots[i][0] - roots[k][0], roots[i][1] - roots[k][1]);
        if (apart > NEAR) continue;
        if (bench && Math.round(t / step) % 30) continue;
        let deepest = 0;
        let which = "";
        let spot: Vec3 = [0, 0, 0];
        for (const p of body(i).sticks)
          for (const q of body(k).sticks) {
            const { gap, at } = between(p, q);
            const depth = p.r + q.r - gap;
            if (depth > deepest) [deepest, which, spot] = [depth, `${p.part}/${q.part}`, at];
          }
        const who = `${one.role}+${there[k].role}`;
        report("people", who, "", `${does(i)}+${does(k)} ${which}`, deepest, spot);
        for (const [a, b] of [
          [i, k],
          [k, i],
        ]) {
          const { bat } = body(a);
          if (!bat) continue;
          for (const q of body(b).sticks) {
            const { gap, at } = between(bat, q);
            report(
              "bat",
              `${there[a].role}>${there[b].role}`,
              "",
              `${does(a)}+${does(b)} ${q.part}`,
              bat.r + q.r - gap,
              at,
            );
          }
        }
      }
      if (loose && Math.hypot(ball[0] - roots[i][0], ball[2] - roots[i][1]) < NEAR) {
        const point: Stick = { part: "ball", a: ball, b: ball, r: BALL_RADIUS };
        for (const q of body(i).sticks) {
          if (q.part === "glove" || q.part === "hand") continue;
          const { gap, at } = between(point, q);
          report("ball", one.role, "", `${does(i)} ${q.part}`, point.r + q.r - gap, at);
        }
      }
      // Ground, bases and fence only for who is on the field, every other time.
      if (bench || one.role.startsWith("pen") || Math.round(t / step) % 3) return;
      const [x, z] = roots[i];
      const angle = Math.atan2(x, -z);
      const nearFence =
        Math.abs(angle) < Math.PI / 4 && Math.hypot(x, z) > fenceDistance(angle) - 1.5;
      const bag = BASES.findIndex((b) => Math.hypot(b[0] - x, b[1] - z) < 1.6);
      for (const q of body(i).sticks)
        for (const p of [q.a, q.b]) {
          report(
            "ground",
            one.role,
            "",
            `${does(i)} ${q.part}`,
            groundHeight(p[0], p[2]) - (p[1] - q.r * 0.6),
            p,
          );
          if (bag >= 0) {
            const [cx, cz] = [BASES[bag][0] + bagInset(bag + 1), BASES[bag][1]];
            // The bag lies square to the base paths, which run at 45 degrees.
            const [dx, dz] = [p[0] - cx, p[2] - cz];
            const [u, v] = [(dx + dz) / Math.SQRT2, (dx - dz) / Math.SQRT2];
            const inside = BAG_HALF - Math.max(Math.abs(u), Math.abs(v));
            const under = BAG_TOP - (p[1] - q.r * 0.6);
            report("base", one.role, "", `${does(i)} ${q.part}`, Math.min(inside, under), p);
          }
          if (nearFence && p[1] < FENCE_HEIGHT) {
            const beyond = Math.hypot(p[0], p[2]) - fenceDistance(Math.atan2(p[0], -p[2])) + q.r;
            // Relievers come out through the gate, and behind the fence is their own pen.
            const pen = one.role === "relief" && (beyond > 0.3 || GATES.some((gate) => Math.hypot(p[0] - gate[0], p[2] - gate[1]) < 1.6)); // prettier-ignore
            if (!pen) report("fence", one.role, "", `${does(i)} ${q.part}`, beyond, p);
          }
        }
    });
  }
  return [...done, ...open.values()];
};
