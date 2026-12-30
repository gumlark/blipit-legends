import type { DefensivePosition, GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import {
  BAG_HALF,
  bagInset,
  DEFENSIVE_POSITIONS,
  distance,
  HOME,
  RUBBER,
  yawToward,
} from "@blipit/scene3d/field/geometry";
import { getMotionInfo, jointsOf, TAG_BAG } from "@blipit/scene3d/motion";
import { palmPoint, solePoint } from "@blipit/scene3d/motion/reach";
import { addScaled, clamp, dot, sub } from "@blipit/scene3d/motion/vec";
import { toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

import type { ActorDraft } from "./actorDraft";
import { headIn, runBases } from "./baserunning";
import { callAtBag } from "./calls";
import type { Bag } from "./fielding";
import { bagSpot } from "./fielding";
import { partOf, recordedThrow, TICKS } from "./recordedBall";
import { offsetBy } from "./route";
import type { ScriptDraft } from "./scriptDraft";

type Attempt = Extract<PlayEvent, { kind: "pickoff" }>;
type Throw = Attempt["pickoff"];
const RUNNERS = ["runner_1", "runner_2", "runner_3"] as const;
const COVERS = ["1B", "2B", "3B"] as const;

const middle = (base: Throw["base"]): GroundPoint => {
  const [x, z] = bagSpot((base - 1) as Bag);
  return [x + bagInset(base), z];
};

/** Hold the runner from the same shortened alignment as the recorded play. */
export const pickoffSetup = (event: Attempt) => {
  const {
    before,
    pickoff: { base },
  } = event;
  const at = middle(base);
  const gap = base === 2 ? 2.3 : base === 3 ? 1.35 : 0.65;
  const facing = base === 2 ? Math.PI / 2 : yawToward(at, HOME);
  return {
    ...before,
    fielderSpots: { ...before.fielderSpots, [COVERS[base - 1]]: offsetBy(at, facing, 0, gap) },
  };
};

/** The full sprint slide has too much forward travel for a return from a short lead.
 * Keep the body proportions and palm contact. Subtract excess displacement from the
 * root as the hips travel, instead of running away from the bag to make room. */
const diveBack = (
  runner: ActorDraft,
  bag: GroundPoint,
  read: number,
  touch: number,
  quick: boolean,
) => {
  const from = runner.where(read).at;
  const yaw = yawToward(from, bag);
  const edge = offsetBy(bag, yaw, 0, -BAG_HALF + 0.0005);

  const length = getMotionInfo("slide_head").markers.touch!;
  const fall = Math.min(length, Math.max(length / 1.5, touch - read - 0.12));
  const down = touch - fall;
  const rise = quick ? 0.85 : runner.lasts("slide_head") - length;
  const room = distance(from, bag);
  const step = Math.max(0, Math.min(room - 2.55, (down - read) * 3.1));
  if (step > 0.08 && down > read + 0.08) {
    runner.go({
      t0: read,
      t1: down,
      via: [offsetBy(from, yaw, 0, step)],
      carry: true,
      turnIn: Math.min(0.25, down - read),
    });
  } else runner.face(read, yaw, Math.max(0, down - read));
  const end = runner.play("slide_head", down, "stand", { longest: fall + rise });
  const slide = runner.track.segments.at(-2)!;
  slide.returnDive = { fall, rise };
  const path = runner.track.path;
  const exit = runner.where(end);
  const actual = runner.where(down).at;
  const { pose, root, scale } = runner.frame(touch);
  const palm = toWorld(root, scale, palmPoint({ ...pose, handL: jointsOf(pose).hand_l }, "l"));
  const dx = edge[0] - palm[0],
    dz = edge[1] - palm[2];
  const launch: GroundPoint = [actual[0] + dx, actual[1] + dz];
  const reach = pose.pelvis[2];
  const keys = [0, 0.1, 0.2, 0.3, 0.38, 0.5, length - 0.04, length].map((local) => {
    const t = (fall * local) / length;
    const share =
      t === 0 ? 0 : Math.max(0, Math.min(1, runner.frame(down + t).pose.pelvis[2] / reach));
    const at: GroundPoint = [actual[0] + share * dx, actual[1] + share * dz];
    // Let the hand finish its reach while the hips are still moving.
    return { t: down + t, at: local === length - 0.04 ? offsetBy(at, yaw, 0, -0.018) : at, yaw };
  });
  const landing = offsetBy([exit.at[0] + dx, exit.at[1] + dz], yaw, 0, 0.09);
  const settle = offsetBy(launch, yaw, 0, 0.09);
  runner.track.path = [
    ...path.filter((k) => k.t < down - 1e-6),
    ...keys,
    { t: touch + rise * 0.35, at: settle, yaw },
    { t: end, at: settle, yaw },
    { t: end, at: landing, yaw: exit.yaw },
  ];
  return end;
};

const sendBack = (draft: ScriptDraft, move: Throw, zero: number) => {
  const { base, lead, dive, readTick, returnTick } = move;
  const runner = draft.get(RUNNERS[base - 1]);
  const bag = middle(base);
  const toward = yawToward(bagSpot((base - 1) as Bag), bagSpot(base));
  const yaw = toward + Math.PI / 2;
  const read = zero + (readTick ?? 0) / TICKS;
  const touch = zero + returnTick / TICKS;
  runner.shuffle({ t0: zero - 1.05, t1: zero - 0.05, to: offsetBy(bag, toward, 0, lead), yaw });
  runner.loop("runner_lead", zero - 0.05);
  if (dive) {
    const up = diveBack(runner, bag, read, touch, move.result === "advance");
    draft.sound(touch - 0.22, "slide", [bag[0], 0, bag[1]], 0.6);
    return up;
  }
  // Leave the lead foot inside the bag despite the shuffle's 5 cm stride
  // increments and the longer stance of a tall player.
  const to = offsetBy(bag, yaw, -(TAG_BAG - 0.08) * runner.scale, 0);

  // The near foot reaches the bag before the trailing foot closes. Align that
  // first step to the recorded return, letting the rest of the shuffle play out.
  const span = Math.floor((touch - read) / 0.04) * 0.04;
  const step = (t0: number) => runner.shuffle({ t0, t1: t0 + span, to, yaw });
  const plant = runner.rehearse(() => {
    step(read);
    let lo = 0,
      hi = span;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const { root, scale, pose } = runner.frame(read + mid);
      const [x, , z] = toWorld(
        root,
        scale,
        solePoint({ ...pose, footL: jointsOf(pose).foot_l }, "l"),
      );
      if (Math.abs(x - bag[0]) + Math.abs(z - bag[1]) < BAG_HALF * Math.SQRT2) hi = mid;
      else lo = mid;
    }
    return hi;
  });
  const finish = touch - plant + span;
  step(touch - plant);
  runner.loop("runner_tag", finish, RUBBER);
  return finish;
};

/** The shortest turns join the arm action after the fielder's usual gather.
 * Nobody can start the throw before the recorded first move. */
const turnAndThrow = (draft: ScriptDraft, zero: number, release: number, bag: GroundPoint) => {
  const pitcher = draft.get("P");
  pitcher.loop("pitch_set", zero - 0.95);
  pitcher.face(zero, bag, Math.min(0.34, release - zero - 0.12));
  pitcher.sync({ motion: "field_throw", marker: "release", at: release, then: "field_ready" });
  const parts = pitcher.track.segments;
  const delivery = parts[parts.length - 2];
  if (delivery.t0 < zero) {
    parts[parts.length - 3].t1 = zero;
    delivery.offset += zero - delivery.t0;
    delivery.t0 = zero;
  }
  draft.passToHand("P", release, { earliest: zero - 0.55 });
  draft.cue({ kind: "booth", beat: "contact", t: release });
  return pitcher.hand("throwing", release);
};

/** A deflection starts a second path at the glove. An untouched miss stays on
 * the incoming flight all the way to the backup. */
const chase = (
  draft: ScriptDraft,
  move: Throw,
  zero: number,
  cover: DefensivePosition,
  hand: Vec3,
) => {
  const loose = move.loose ?? move.path;
  const start = zero + loose.startTick / TICKS;
  const recovered = move.recoveryTick ?? loose.startTick + loose.points.at(-1)![0];
  const time = zero + recovered / TICKS;
  const fly = recordedThrow(loose, time - start, start, time, hand);
  draft.fly(...fly);
  draft.threw({ from: "P", t0: start, t1: time });
  const point = fly.at(-1)!.to;
  if (!move.recoveredBy || move.recoveryTick === undefined) {
    draft.dead(time, point);
    return time;
  }
  const who = move.recoveredBy;
  const actor = draft.get(who);
  // The backup reads the release. The covering fielder has to react to
  // the miss first. Never cut away from the original catch before contact.
  const away =
    who === cover
      ? Math.min(time, zero + move.catchTick / TICKS + 0.18)
      : zero + move.releaseTick / TICKS + 0.45;
  const from = actor.where(away).at;
  const yaw = yawToward(from, [point[0], point[2]]);
  const motion =
    point[1] < 0.55 ? "field_ground" : point[1] > 1.55 ? "field_catch_high" : "field_catch_chest";
  const at = actor.spotFor(motion, "catch", point, yaw);
  const lead = actor.markerOf(motion, "catch");
  const left = Math.max(0, time - away);
  const travel = Math.min(left, Math.max(left - lead, distance(from, at) / 8.23));
  const startPickup = time - left + travel;
  if (travel > 0.04) actor.go({ t0: away, t1: startPickup, via: [at], yaw, square: true });
  // Join a short pickup already in motion rather than backdating the whole clip.
  const offset = Math.max(0, lead - (time - startPickup));
  actor.play(motion, startPickup, "stand", { longest: actor.lasts(motion) - offset });
  actor.track.segments.at(-2)!.offset = offset;
  actor.reach("glove", time, point, Math.min(0.25, time - zero - move.catchTick / TICKS));
  draft.hold(time, who, "glove");
  draft.sound(time, "glove_catch", point, 0.55);
  return time;
};

/** The engine records a tag along the running line. Match that point to the
 * nearest forearm or thigh on the actual athlete at the recorded instant. */
const sweepPoint = (
  runner: ActorDraft,
  t: number,
  dive: boolean,
  aim: Vec3,
  approach?: number,
): Vec3 => {
  const { root, pose, scale } = runner.frame(t);
  const joints = jointsOf(pose);
  const limbs = dive
    ? [
        [joints.hand_l, joints.lowerarm_l],
        [joints.hand_r, joints.lowerarm_r],
      ]
    : [
        [joints.thigh_l, joints.calf_l],
        [joints.thigh_r, joints.calf_r],
      ];
  // A fielder on the foul side tags the first thigh in the sweep.
  // Keep the recorded height and approach from outside the runner.
  const facing: Vec3 | undefined =
    approach === undefined ? undefined : [Math.sin(approach), 0, Math.cos(approach)];
  let shortest = Infinity;
  let near = aim;
  for (const [start, end] of limbs) {
    const a = toWorld(root, scale, start);
    const b = toWorld(root, scale, end);
    const along = sub(b, a);
    const k = clamp(
      facing && Math.abs(along[1]) > 1e-4
        ? (aim[1] - a[1]) / along[1]
        : dot(sub(aim, a), along) / Math.max(1e-8, dot(along, along)),
      0,
      1,
    );
    const point = addScaled(a, along, k);
    if (facing) {
      const depth = dot(sub(point, aim), facing);
      if (depth < shortest) {
        shortest = depth;
        near = addScaled(point, facing, -0.065);
      }
      continue;
    }
    const delta = sub(aim, point);
    const gap = Math.hypot(...delta);
    if (gap < shortest) {
      shortest = gap;
      // The ball is inside the pocket, on the near side of the limb.
      near = gap < 0.065 ? aim : addScaled(point, delta, 0.065 / gap);
    }
  }
  return near;
};

const takeThrow = (
  draft: ScriptDraft,
  move: Throw,
  zero: number,
  cover: DefensivePosition,
  hand: Vec3,
) => {
  const { base, tagPoint, tagTick, catchTick, releaseTick, miss, path } = move;
  const receive = zero + catchTick / TICKS;
  const release = zero + releaseTick / TICKS;
  const actor = draft.get(cover);
  const bag = middle(base);
  // Approach a standing runner at third from the foul side of the line.
  // Leave a forearm's reach for the sweep instead of leaning over the runner.
  const sideOn = base === 3 && !move.dive && tagPoint !== null;
  const yaw = sideOn ? yawToward(bag, bagSpot(1)) : yawToward(bag, RUBBER);
  const aim = partOf(
    path.points.map(([t, x, y, z]) => ({ t, at: [x, y, z] as Vec3 })),
    0,
    catchTick - path.startTick,
  ).at(-1)!.at;
  const target: Vec3 = [aim[0] + bagInset(base), aim[1], aim[2]];
  const sweep =
    tagPoint && tagTick !== null
      ? sweepPoint(
          draft.get(RUNNERS[base - 1]),
          zero + tagTick / TICKS,
          move.dive,
          [tagPoint[0] + bagInset(base), tagPoint[1], tagPoint[2]],
          sideOn ? yaw : undefined,
        )
      : null;
  const motion = sweep
    ? "field_tag"
    : target[1] < 0.55
      ? "field_ground"
      : target[1] > 1.55
        ? "field_catch_high"
        : "field_catch_chest";
  const spot = sweep
    ? actor.spotFor("field_tag", "touch", sweep, yaw)
    : miss === "throw"
      ? bag
      : actor.spotFor(motion, "catch", target, yaw);
  const stand = sideOn ? offsetBy(spot, yaw, 0, -0.32 * actor.scale) : spot;
  const arrive = receive - actor.markerOf(motion, "catch");
  actor.go({ t0: zero + 0.1, t1: arrive, via: [stand], yaw, square: true, then: "field_ready" });
  if (miss === "throw") {
    actor.loop("field_watch", arrive, [aim[0], aim[2]]);
    return chase(draft, move, zero, cover, hand);
  }
  const settled = actor.sync({ motion, marker: "catch", at: receive, then: "stand" });
  const tag = tagTick === null ? null : zero + tagTick / TICKS;
  const ease = tag === null ? 0.25 : Math.min(0.2, tag - receive);
  actor.reach("glove", receive, target, ease);
  if (sweep && tag !== null) {
    actor.reach("glove", tag, sweep, 0.32);
    // On a snap tag, keep the glove on the runner through the clip's own
    // sweep so that the arm doesn't wind up for a second swipe.
    const through = arrive + actor.markerOf(motion, "touch");
    if (through > tag + 0.01) actor.reach("glove", through, sweep, 0.32);
    // After the sweep, shuffle back facing the play so the runner can rise.
    if (move.dive) {
      const t0 = Math.max(settled, tag + 0.35);
      const from = actor.where(t0).at;
      actor.shuffle({ t0, t1: t0 + 0.68, to: offsetBy(from, yaw, 0, -0.85), yaw });
    }
  }
  const glove = actor.hand("glove", receive);
  draft.fly(...recordedThrow(path, receive - release, release, receive, hand, glove));
  draft.threw({ from: "P", to: cover, t0: release, t1: receive });
  draft.sound(receive, "glove_catch", glove, miss ? 0.32 : 0.8);
  if (miss === "drop") {
    draft.drop(receive, cover);
    return chase(draft, move, zero, cover, glove);
  }
  draft.hold(receive, cover, "glove");
  return tag ?? receive;
};

const advanceRunners = (draft: ScriptDraft, event: Attempt, zero: number, after: number) => {
  const { pickoff: move } = event;
  let last = after;
  for (const { from, to } of event.moves) {
    if (from === "batter" || to === "out" || from === to) continue;
    const role = RUNNERS[from];
    const next = to === "home" ? 3 : to;
    const award = move.result === "excessDisengagement";
    const arrival = move.advanceTick;
    const end =
      !award && arrival !== undefined ? zero + arrival / TICKS : after + (award ? 6.5 : 4.1);
    const start = award
      ? after
      : zero + Math.max(move.catchTick, move.returnTick) / TICKS + (move.dive ? 0.85 : 0.35);
    runBases(draft, role, {
      from,
      to: next,
      start,
      arrive: end,
      speed: 0,
      finish: next === 3 ? "score" : "stop",
    });
    if (next === 3) {
      draft.plateAt = end;
      draft.wonBy = role;
    }
    last = Math.max(last, end);
  }
  return last;
};

/** Repeated attempts share a pitch number but each has its own lead, receiver,
 * flight and clock from the first move. No pitch crosses the plate. */
export const playPickoff = (draft: ScriptDraft, event: Attempt, ready: number) => {
  const move = event.pickoff;
  const base = move.base;
  const role = RUNNERS[base - 1];
  const cover =
    DEFENSIVE_POSITIONS.find((pos) => draft.get(pos).track.playerId === move.receiver) ??
    COVERS[base - 1];
  const zero = ready + 1.15;
  const release = zero + move.releaseTick / TICKS;
  const touch = zero + move.returnTick / TICKS;
  const bag = middle(base);
  draft.significance = event.endsGame ? 1 : move.result === "return" ? 0.2 : 0.65;
  draft.quiet.push([0, ready]);
  draft.shot({ t: 0, kind: "infield_action", subject: "ball", includeRunners: true });
  draft.get("C").loop("catcher_crouch", ready);
  draft.get("batter").loop("bat_stance", ready);
  draft.get("ump_plate").loop("umpire_ready", ready);
  draft.get(cover).loop("field_ready", ready);
  const up = sendBack(draft, move, zero);
  const hand = turnAndThrow(draft, zero, release, bag);
  const taken = takeThrow(draft, move, zero, cover, hand);
  const out = move.result === "out";
  const decision = (out ? taken : Math.max(touch, taken)) + 0.4;
  if (move.miss === null) {
    callAtBag(draft, (base - 1) as Bag, {
      t: decision,
      call: out ? "out" : "safe",
      from: zero,
      beaten: touch,
    });
    const ump = draft.get(draft.call!.by).where(decision).at;
    const focus = offsetBy(bag, yawToward(bag, ump), 0, Math.max(0, distance(bag, ump) - 4.4));
    draft.shot({
      t: zero + move.catchTick / TICKS - 0.08,
      kind: "infield_high",
      subject: cover,
      size: "full",
      focus,
    });
    if (move.result === "excessDisengagement")
      draft.shot({
        t: draft.call!.until,
        kind: "infield_action",
        subject: "ball",
        includeRunners: true,
      });
    if (out && !event.endsHalf)
      headIn(draft, role, { t: Math.max(decision + 0.5, up), team: event.battingTeam });
  }
  const later = Math.max(up, decision + 0.4);
  const end = advanceRunners(draft, event, zero, later);
  draft.revealAt =
    move.result === "advance"
      ? Math.max(decision, zero + (move.advanceTick ?? 0) / TICKS)
      : decision;
  if (event.runs > 0) draft.revealAt = Math.max(draft.revealAt, draft.plateAt);
  draft.highlight = [zero - 0.6, draft.revealAt + 0.9];
  return Math.max(draft.call?.until ?? 0, end, draft.revealAt + 1, up);
};
