import type { Vec3 } from "../field/geometry";
import { groundHeight } from "../field/ground";
import {
  add,
  addScaled,
  cross,
  dot,
  length,
  mix,
  normalize,
  reject,
  scale,
  sub,
} from "../motion/vec";
import { bottomHand, handPoint, sampleActor } from "./sampling";
import type { ActorTrack } from "./types";

/** A bat on its own: the middle of where the bottom hand was, and which way the barrel points. */
export interface LyingBat {
  at: Vec3;
  dir: Vec3;
}

const GRAVITY = 9.81;
const STEP = 1 / 480;
/** Moments kept for the picture: every so many steps. */
const KEEP = 4;
/** It has come to rest long before this, in seconds. */
const LONGEST = 4;
/** Metres up from the bottom hand to where a bat balances: toward the barrel, which is the heavy end. */
const BALANCE = 0.485;
/** Square metres: how hard it is to turn end over end, for each kilogram. */
const INERTIA = 0.058;
/** The two ends that can touch the ground: metres from the balance point, and how thick they are. */
const ENDS = [
  { along: -0.075 - BALANCE, radius: 0.0247 },
  { along: 0.74 - BALANCE, radius: 0.0329 },
] as const;
/** What is left of the speed at which an end hits the dirt or the grass. */
const BOUNCE = 0.36;
/** Slower than this, metres a second, an end no longer bounces. */
const SETTLES = 0.35;
const GRIP = 0.45;
/** Metres a second it loses every second as it rolls on its side. */
const ROLLS = 0.9;
/** Seconds before it leaves the hand over which its movement is measured. */
const LET_GO = 0.04;
/** An arm carries a bat along faster than anybody lets go of it. */
const FASTEST = 3.2;
const FASTEST_TURN = 7;

/** Not longer than `most`. */
const within = (v: Vec3, most: number): Vec3 => {
  const size = length(v);
  return size > most ? scale(v, most / size) : v;
};

const inHand = (track: ActorTrack, t: number): LyingBat => {
  const { pose, root } = sampleActor(track, t);
  // It falls from the hand that has the knob end.
  const holding = (bottomHand(track) === "l") === (track.throws === "R") ? "glove" : "throwing";
  const [x, y, z] = pose.batDir ?? [0, -1, 0];
  const [c, s] = [Math.cos(root.yaw), Math.sin(root.yaw)];
  return { at: handPoint(track, t, holding), dir: normalize([x * c + z * s, y, z * c - x * s]) };
};

/** From the hand to where it lies: thrown on by the arm, turning over its heavy end, off the ground. */
const fall = (track: ActorTrack, dropped: number): LyingBat[] => {
  const size = track.physique.height;
  const [before, last] = [dropped - LET_GO, dropped].map((t) => inHand(track, t - 1e-3));
  let dir = last.dir;
  let middle = addScaled(last.at, dir, BALANCE * size);
  const was = addScaled(before.at, before.dir, BALANCE * size);
  let speed = within(scale(sub(middle, was), 1 / LET_GO), FASTEST);
  let turn = within(scale(cross(before.dir, dir), 1 / LET_GO), FASTEST_TURN);
  const inertia = INERTIA * size * size;
  const kept: LyingBat[] = [];
  for (let step = 0; step * STEP < LONGEST; step += 1) {
    if (step % KEEP === 0) kept.push({ at: addScaled(middle, dir, -BALANCE * size), dir });
    speed = [speed[0], speed[1] - GRAVITY * STEP, speed[2]];
    let down = 0;
    for (const { along, radius } of ENDS) {
      const arm = scale(dir, along * size);
      const end = add(middle, arm);
      const under = groundHeight(end[0], end[2]) + radius * size - end[1];
      if (under < 0) continue;
      down += 1;
      const moves = add(speed, cross(turn, arm));
      // Straight up on this end, as heavy as it is there.
      const push = (way: Vec3, by: number): void => {
        const twist = cross(arm, way);
        const hit = by / (1 + dot(twist, twist) / inertia);
        speed = addScaled(speed, way, hit);
        turn = addScaled(turn, twist, hit / inertia);
      };
      if (moves[1] < 0) push([0, 1, 0], -moves[1] * (moves[1] < -SETTLES ? 1 + BOUNCE : 1));
      // On its side it rolls. Along its length, or on its tip, it is held by the ground.
      const slides: Vec3 = [moves[0], 0, moves[2]];
      const flat = 1 - Math.min(1, Math.abs(dir[1]) * 4);
      const drag = addScaled(slides, reject(slides, dir), -flat);
      const way = length(drag);
      const most = GRIP * Math.max(-moves[1] * (1 + BOUNCE), GRAVITY * STEP);
      if (way > 1e-5) push(scale(drag, -1 / way), Math.min(way, most));
      middle = [middle[0], middle[1] + under * 0.5, middle[2]];
      const lift = cross(arm, [0, 1, 0]);
      dir = normalize(add(dir, cross(scale(lift, (under * 0.5) / (inertia + dot(arm, arm))), dir)));
    }
    if (down) {
      const slower = (v: Vec3, by: number): Vec3 => {
        const now = length(v);
        return now > by ? scale(v, 1 - by / now) : [0, 0, 0];
      };
      speed = slower(speed, (ROLLS * STEP * down) / 2);
      turn = slower(turn, ROLLS * 2 * STEP * down);
    }
    middle = addScaled(middle, speed, STEP);
    turn = reject(turn, dir);
    dir = normalize(add(dir, cross(scale(turn, STEP), dir)));
  }
  return kept;
};

const falls = new WeakMap<ActorTrack, LyingBat[]>();

/** Where a bat is that somebody let go of, or null while it is in his hands or if he had none. */
export const droppedBat = (track: ActorTrack, t: number): LyingBat | null => {
  const dropped = track.equipment.batUntil;
  if (dropped === undefined || !Number.isFinite(dropped) || t < dropped) return null;
  let moments = falls.get(track);
  if (!moments) falls.set(track, (moments = fall(track, dropped)));
  const place = Math.min((t - dropped) / (STEP * KEEP), moments.length - 1);
  const [a, b] = [Math.floor(place), Math.ceil(place)].map((i) => moments[i]);
  const k = place - Math.floor(place);
  return { at: mix(a.at, b.at, k), dir: normalize(mix(a.dir, b.dir, k)) };
};
