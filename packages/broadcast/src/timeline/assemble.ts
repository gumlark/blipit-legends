import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import {
  distance,
  dugoutDoor,
  FIELDER_SPOTS,
  FIRST,
  onDeckSpot,
  UMPIRE_SPOTS,
  yawToward,
} from "@blipit/scene3d/field/geometry";
import { getMotionExit, getMotionInfo, slideSeconds, turnSeconds } from "@blipit/scene3d/motion";
import { BRUSHES } from "@blipit/scene3d/motion/clips/betweenField";
import type { Cosmetic } from "@blipit/scene3d/timeline/cosmetic";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { turnBy } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, Fieldwork, Pacing, ShotKind } from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";

import { type ActorDraft, runKeepsFacing } from "./actorDraft";
import { brushPlate } from "./brushPlate";
import { battingSide } from "./cast";
import { plateDirt } from "./chalkWear";
import { coachCrosses } from "./coachWalk";
import {
  behindRail,
  doorFor,
  isBelow,
  lastPart,
  wayFromSeat,
  wayIn,
  wayOff,
  wayOut,
} from "./dugoutWay";
import { workBefore } from "./groundsCrew";
import { keepApart, spotAt } from "./keepApart";
import { fetchGear } from "./looseGear";
import { offsetBy, routeLength, travel } from "./route";
import type { ScriptDraft } from "./scriptDraft";
import type { Stage, StagePlayer } from "./stage";
import { castFor, matchStage, nearDugout } from "./stage";
import { putOnUmpiresMask } from "./umpireMask";
import type { WarmupMoment } from "./warmups";
import { CLOSE_ENOUGH, roundTheHorn, UMPIRE_LEAVES, warmUp } from "./warmups";
import { weariness } from "./weariness";

type CastMember = ReturnType<typeof castFor>[number];
type PreKind = "same_batter" | "new_batter" | "new_half" | "stretch" | "opening" | "first_pitch";

/** Seconds of baseball time before the pitcher comes set. */
const LEAD_TIME: Record<Exclude<Pacing, "instant">, Record<PreKind, number>> = {
  realistic: {
    same_batter: 6.8,
    new_batter: 11.5,
    new_half: 22,
    stretch: 48,
    opening: 5,
    first_pitch: 20,
  },
  brisk: { same_batter: 2.6, new_batter: 5, new_half: 8, stretch: 15, opening: 3, first_pitch: 8 },
  fast: {
    same_batter: 0.8,
    new_batter: 1.8,
    new_half: 3,
    stretch: 4,
    opening: 1.5,
    first_pitch: 3,
  },
};

const JOG = 4.6;
const HUSTLE = 6.2;
const WALK = 1.7;

/** The side in the field comes out and has time to get loose. */
const BREAKS: ReadonlySet<PreKind> = new Set<PreKind>(["new_half", "stretch", "first_pitch"]);

/** What kind of wait comes before the pitch, and who has to move during it. */
export interface Assembly {
  kind: PreKind;
  /** Everyone is in place, the field is clear and the pitcher can come set. */
  ready: number;
  /** When the pitcher has the ball. */
  armed: number;
  /** What people warming up are doing, for the cameras to choose from. */
  moments: WarmupMoment[];
  /** Somebody is farther along than the last play left them, which the picture must not show. */
  edited: boolean;
  /** The last picture before this play. */
  after?: ShotKind;
  /** The booth may still be telling about a change. */
  announced?: boolean;
  /** What the grounds crew does meanwhile. */
  fieldwork?: Fieldwork | null;
}

const kindOf = (state: State, stage: Stage | null, batterId: string | null): PreKind => {
  if (!stage || stage.players.length === 0) {
    const untouched = state.inning === 1 && state.atBat === 0 && state.outs === 0;
    return untouched && !state.balls && !state.strikes && state.batterIndex[0] === 0
      ? "first_pitch"
      : "opening";
  }
  // Also after a substitution between two halves, when everyone is still inside.
  if (stage.coaches !== state.atBat)
    return state.inning === 7 && state.atBat === 1 ? "stretch" : "new_half";
  const was = stage.players.find((p) => p.role === "batter");
  return was?.playerId === batterId ? "same_batter" : "new_batter";
};

/** Unhurried travel time: a walk for a few steps, a jog across the field. */
const strollSeconds = (metres: number): number =>
  metres < 0.3 ? 0 : metres / (metres < 9 ? WALK : metres > 60 ? 5.4 : JOG) + 0.6;

/** An easy walk with time to slow down over the last steps. */
const walkSeconds = (metres: number): number => (metres < 0.3 ? 0 : metres / WALK + 0.6);

/** A follow-through leaves the pitcher facing home a few steps down the slope.
 * Plant and turn before setting off, then turn back on the rubber. A shortened
 * broadcast can pick up after the return if even those steps won't fit. */
const backToRubber = (
  draft: ScriptDraft,
  member: CastMember,
  origin: StagePlayer,
  { start, deadline, edits }: { start: number; deadline: number; edits: boolean },
): boolean => {
  const heading = yawToward(origin.at, member.at);
  const metres = distance(origin.at, member.at);
  const walk = walkSeconds(metres);
  const out = turnSeconds(turnBy(0, heading - origin.yaw, 1));
  const home = turnSeconds(turnBy(0, member.yaw - heading, 1));
  if (edits && start + out + walk + home > deadline) {
    // Back up the slope still facing home. From a seat, leave time for the
    // steps so that the viewer doesn't have to blink between every pitch.
    const quickest = start + slideSeconds(metres);
    const until = draft.fromStands ? start + walk : deadline;
    if (Math.abs(turnBy(0, member.yaw - origin.yaw, 1)) < 0.4 && until >= quickest) {
      const pitcher = draft.add({ ...member, at: origin.at, yaw: origin.yaw, idle: "stand" });
      pitcher.shuffle({
        t0: start,
        t1: Math.min(start + walk, until),
        to: member.at,
        yaw: member.yaw,
        upright: true,
      });
      // The shuffle rounds its exit angle. Square up on the rubber and let
      // the closing step settle before the sign or set changes the stance.
      pitcher.face(pitcher.arrival, member.yaw);
      return false;
    }
    draft.add({ ...member, idle: "stand" });
    return true;
  }
  const pitcher = draft.add({ ...member, at: origin.at, yaw: origin.yaw, idle: "stand" });
  const t0 = pitcher.face(start, heading);
  // Finish gathering the return and keep the hands together through the
  // pivot. The glove still eases away from the catch point after the cut.
  const caught = origin.returnCatch;
  if (caught && caught.segment.t1 <= t0 && origin.throws === member.side) {
    pitcher.track.segments[0] = { ...caught.segment, t1: t0 };
    pitcher.track.reaches.push(caught.reach);
  }
  pitcher.go({ t0, t1: t0 + walk, via: [member.at], yaw: member.yaw });
  // Neither a return throw nor an idle gesture should interrupt the final turn.
  pitcher.loop("stand", pitcher.arrival);
  return false;
};

/** Room people leave each other when they pass, metres. */
const BERTH = 1.6;

/** Waypoints that lead round whoever is standing in the way. */
const around = (from: GroundPoint, to: GroundPoint, others: readonly GroundPoint[]) => {
  const metres = distance(from, to);
  if (metres < BERTH * 2) return [];
  const [dx, dz] = [(to[0] - from[0]) / metres, (to[1] - from[1]) / metres];
  return others
    .map((at) => {
      const [x, z] = [at[0] - from[0], at[1] - from[1]];
      // Along the way, and to the right of it. Whoever is closer is stepped round later.
      return { at, along: x * dx + z * dz, right: z * dx - x * dz };
    })
    .filter(
      ({ along, right }) => along > BERTH && along < metres - 1 && Math.abs(right) < BERTH * 0.75,
    )
    .sort((a, b) => a.along - b.along)
    .filter(({ along }, i, all) => i === 0 || along - all[i - 1].along > BERTH)
    .map(({ at, right }): GroundPoint => {
      const side = right > 0 ? -BERTH : BERTH;
      return [at[0] - dz * side, at[1] + dx * side];
    });
};

interface Errand {
  start: number;
  deadline: number;
  /** Where others stand meanwhile. */
  others?: readonly GroundPoint[];
  /** Closer than this is not worth a walk, metres. */
  near?: number;
  /** The way out of the dugout. */
  lane?: readonly GroundPoint[];
}

/**
 * Nobody marks a fielder's spot in the grass, but the pitcher and the catcher have theirs, and
 * a first baseman who holds a runner has the bag.
 */
const roams = ({ role, at }: CastMember): boolean =>
  /^(1B|2B|3B|SS|LF|CF|RF)$/.test(role) && !(role === "1B" && distance(at, FIRST) < 1);

/** Brings someone to a spot by a deadline at a believable speed, without ever jumping. */
const bring = (
  actor: ActorDraft,
  to: { at: GroundPoint; yaw: number },
  { start, deadline, others = [], near = 0.3, lane = [] }: Errand,
): number => {
  const from = actor.where(start).at;
  const metres = routeLength([from, ...lane, to.at]);
  if (metres < near) {
    return actor.face(start, to.yaw);
  }
  const t1 = Math.min(deadline, start + strollSeconds(metres));
  const last = lane[lane.length - 1] ?? from;
  actor.go({ t0: start, t1, via: [...lane, ...around(last, to.at, others), to.at], yaw: to.yaw });
  return t1;
};

const leisurely = (metres: number): number => metres / (metres > 20 ? JOG : 2.4);

/** Seconds someone leaving the field needs, at an unhurried pace. */
const exitSeconds = (player: StagePlayer): number => {
  return leisurely(routeLength([player.at, ...wayOff(player.team, player.role)]));
};

/** Metres a second at most for an umpire who has to be back before the next pitch. */
const AMBLE = 3.4;

/**
 * Where to pick an umpire up when there is no time for the whole walk back. The camera opens on a
 * cutaway, so this is an edit, not a teleport.
 */
const backToPost = (from: GroundPoint, to: GroundPoint, seconds: number): GroundPoint => {
  const metres = distance(from, to);
  const k = 1 - Math.min(1, (Math.max(0, seconds) * AMBLE) / Math.max(0.1, metres));
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
};

/** Where the plate umpire waits until the boxes are chalked. */
const ASIDE: GroundPoint = [-2, 4.6];

/** A small brush is only there for whoever listens for it, between the crowd and the organ. */
const BRUSH_HEARD = 0.16;
const ON_PLATE: Vec3 = [0, 0.05, -0.215];

/**
 * The crew, on the way back to their posts from wherever the last play took them. Returns when the
 * plate umpire has his mask on again, if he had it off. With `waits` the next pitch does so for him.
 */
export const addUmpires = (
  draft: ScriptDraft,
  stage: Stage | null,
  {
    ready,
    edits,
    boxed,
    waits: held = false,
    brushes = null,
  }: {
    ready: number;
    edits: boolean;
    /** Before a game: when the catcher's box, where the plate umpire will stand, is chalked. */
    boxed?: number;
    waits?: boolean;
    /** Home plate is too dirty: he brushes it, going round the side this hitter doesn't stand on. */
    brushes?: "L" | "R" | null;
  },
): number => {
  let masked = 0;
  const posts = [
    ["ump_plate", "plate"],
    ["ump_first", "first"],
    ["ump_second", "second"],
    ["ump_third", "third"],
  ] as const;
  for (const [role, post] of posts) {
    const at = UMPIRE_SPOTS[post];
    const plate = post === "plate";
    const yaw = plate ? Math.PI : yawToward(at, [0, -14]);
    const was = stage?.umpires?.find((umpire) => umpire.role === role);
    const start = 0.3;
    const waits = plate && boxed !== undefined && boxed > 0;
    const away = was ? distance(was.at, at) : 0;
    // Where nothing hides it they walk on after a short scene, and the next one takes over.
    const deadline = Math.max(start + 0.1, ready - 0.6, edits ? 0 : start + away / AMBLE);
    const actor = draft.add({
      role,
      team: null,
      // Saves from before games had umpires don't say who they are.
      playerId: draft.state.umpires?.[post].id ?? role,
      at: waits ? ASIDE : was ? (edits ? backToPost(was.at, at, deadline - start) : was.at) : at,
      yaw: was?.yaw ?? yaw,
      side: "R",
      equipment: { glove: "none", head: plate ? "mask" : "cap" },
      idle: "stand",
    });
    if (was) {
      const swept =
        plate && brushes && !edits
          ? brushPlate(actor, { at, yaw }, { start, deadline, batter: brushes })
          : null;
      if (swept) {
        draft.brushed = swept.brushed;
        const { from, until } = swept.brushed;
        for (let t = from; t < until - 1e-3; t += BRUSHES.stroke)
          draft.sound(t, "plate_brush", ON_PLATE, BRUSH_HEARD);
        actor.track.equipment = { ...actor.track.equipment, tool: "brush" };
      }
      const back = swept?.back ?? bring(actor, { at, yaw }, { start, deadline });
      if (was.holdsMask && !edits)
        masked = putOnUmpiresMask(actor, { back, ready: held ? Infinity : ready }) ?? 0;
    }
    // They stay off the dirt behind the plate while somebody works on it.
    else if (waits)
      actor.go({
        t0: Math.max(start, boxed + 1),
        t1: Math.max(start, boxed + 1) + 2.6,
        via: [at],
        yaw,
      });
  }
  return masked;
};

/** On the bench, or close enough to it to need the opening to get out. */
const isInDugout = (player: StagePlayer): boolean =>
  player.role.startsWith("bench_") || nearDugout(player) || behindRail(player.at, player.team);

/** What somebody on the way off is called: coaches keep the name of their post. */
const roleOff = (player: StagePlayer, index: number): ActorRole =>
  player.role.startsWith("coach_") ? player.role : `exit_${index}`;

/** Seconds between two people going through the same opening. */
const IN_TURN = 0.5;

/** Walks someone who has nothing left to do here off the field, through the dugout and out of sight. */
export const sendOff = (
  draft: ScriptDraft,
  player: StagePlayer,
  {
    index,
    gone,
    edits,
    others,
    arrivals,
  }: {
    index: number;
    gone: number;
    /** Picks them up farther along if time is short. */
    edits: boolean;
    others: readonly GroundPoint[];
    arrivals: Map<string, number[]>;
  },
): boolean => {
  // People on the bench are off the field already, and get their seats again later.
  if (player.role.startsWith("bench_") || isBelow(player.at, player.team)) return false;
  const [outside, inside, ...usual] = wayOff(player.team, player.role);
  const t0 = Math.min(0.1 * (index % 4), gone / 4);
  const near =
    distance(player.at, inside) <= distance(outside, inside) || behindRail(player.at, player.team);
  // From inside they take whichever doorway is nearer.
  const ways = (["batter", "exit_0"] as const).map((role) => {
    const [before, hidden] = wayOff(player.team, role).slice(2);
    return { door: doorFor(role), before, hidden };
  });
  const [usualBefore, usualHidden] = usual as [GroundPoint, GroundPoint];
  const choice = near
    ? ways.sort((a, b) => distance(player.at, a.hidden) - distance(player.at, b.hidden))[0]
    : { door: doorFor(player.role), before: usualBefore, hidden: usualHidden };
  if (!choice) return false;
  const { door: chosenDoor, before, hidden } = choice;
  const past = near && distance(player.at, hidden) < distance(before, hidden);
  const way = [
    player.at,
    ...(near ? [] : [...around(player.at, outside, others), outside, inside]),
    ...(past ? [] : [before]),
    hidden,
  ];
  const [at, ...via] = edits ? lastPart(way, (gone - t0) * HUSTLE) : way;
  const cut = distance(at, player.at) > EDITED;
  // Through the opening one after the other.
  const door = `${player.team} ${chosenDoor}`;
  const taken = arrivals.get(door) ?? [];
  const metres = routeLength([at, ...via]);
  const below = Math.min(metres, routeLength([inside, before, hidden]));
  const share = near ? 0 : metres / Math.max(0.1, metres - below);
  const out = `${door} below`;
  const ended = arrivals.get(out) ?? [];
  const wanted = t0 + leisurely(metres - below);
  // No later than leaves time to get from there to where nobody sees them.
  const latest = gone - below / HUSTLE;
  const later = Array.from({ length: 40 }, (_, i) => wanted + i * 0.1).find(
    (t) =>
      t <= latest &&
      taken.every((other) => Math.abs(other - t) >= IN_TURN) &&
      // Nor does anybody run into whoever went in before them at a walk.
      ended.every((other) => Math.abs(other - t0 - (t - t0) * share) >= IN_TURN),
  );
  // The picture has cut away from whoever has no time left: they are inside by now.
  if (later === undefined && cut) return true;
  // Prefer finishing the hitter's actual stride when the doorway and deadline allow.
  const walk = player.exitWalk;
  const continued =
    walk &&
    !edits &&
    !near &&
    !others.length &&
    index === 0 &&
    walk.atDoor > 0 &&
    walk.step.t1 <= gone &&
    taken.every((t) => Math.abs(t - walk.atDoor) >= IN_TURN) &&
    ended.every((t) => Math.abs(t - walk.step.t1) >= IN_TURN)
      ? walk
      : undefined;
  const atDoor = continued?.atDoor ?? later ?? Math.max(t0, Math.min(latest, wanted));
  arrivals.set(door, [...taken, atDoor]);
  const actor = draft.add({
    role: roleOff(player, index),
    team: player.team,
    playerId: player.playerId,
    at,
    yaw: player.yaw,
    side: player.throws,
    throws: player.throws,
    equipment: { ...player.equipment, batUntil: player.hasBat ? Infinity : undefined },
    idle: "stand",
  });
  // Whoever is inside already waits for their turn before they go.
  const start = near ? Math.max(t0, Math.min(atDoor, gone - metres / HUSTLE)) : t0;
  const t1 =
    continued?.step.t1 ??
    (near ? Math.min(gone, start + metres / 2.4) : t0 + (atDoor - t0) * share);
  arrivals.set(out, [...ended, t1]);
  if (continued) {
    actor.track.path = continued.path;
    actor.track.segments = [continued.step];
    actor.loop("stand", t1);
  } else actor.go({ t0: start, t1, via });
  actor.hide(t1);
  return cut;
};

/** Metres anybody may be from where the last play left them before a viewer would notice. */
const EDITED = 0.8;

/** Seconds the hitters let the coaches go ahead, who only walk. */
const AFTER_COACHES = 3;
/**
 * Seconds a pitcher and a catcher need once both are out there: a warm-up pitch before the first
 * hitter walks across in front of the plate, and time to get set after it.
 */
const WARM_UP = 13.5;
/** Latest anyone sets off, so a realistic wait can be made long enough for all of them. */
const SET_OFF = 1.1;
/** Everyone is still this long before the pitcher comes set. */
const SETTLE = 1.1;

/** Stepping into the box and digging in, with a moment to square up to the plate first. */
const STEP_IN = getMotionInfo("bat_step_in").duration + 0.5;
/** One practice swing beside the box, before stepping in. */
const PRACTICE = getMotionInfo("bat_loosen", { style: 1 }).duration + 0.1;
/** Shortest walk worth showing before that. */
const APPROACH = 2;
/** From farther away than this, hitters jog in and only walk the last part. */
const FAR = 25;

/** Start the step far enough from the plate for this hitter's stride to end in the box. */
const besideBox = ({ at, yaw, side }: CastMember, scale: number): GroundPoint => {
  const { x, z } = getMotionExit("bat_step_in", { side });
  return offsetBy(at, yaw, -x * scale, -z * scale);
};

/**
 * A hitter's way to the plate: behind the umpire if the box is on the far side, then round to come
 * in from behind the box, so the last steps already face the plate. Ends in the box, or beside it.
 */
const wayToBox = (from: GroundPoint, post: CastMember, stops: boolean): GroundPoint[] => {
  const { at, yaw } = post;
  const beside = besideBox(post, 1);
  const out = Math.sign(at[0]);
  const behind: GroundPoint[] =
    from[0] * out < 0
      ? [
          [-out * 1.5, UMPIRE_SPOTS.plate[1] + 1.9],
          [out * 1.9, UMPIRE_SPOTS.plate[1] + 1.4],
        ]
      : [];
  const near = distance(from, beside) < 2;
  return [
    from,
    ...(near ? [] : [...behind, [out * 3.3, 1] as GroundPoint, offsetBy(beside, yaw, 0, -1)]),
    beside,
    ...(stops ? [] : [at]),
  ];
};

/** Metres from the plate that leave the umpire, the catcher and both boxes alone. */
const ROUND_PLATE = 11;

/** The jog in from the outfield to the on-deck circle, on the near side of the plate. */
export const jogIn = (from: GroundPoint, deck: GroundPoint): GroundPoint[] => {
  const metres = distance(from, deck);
  if (metres < 0.01) return [deck];
  const [dx, dz] = [(deck[0] - from[0]) / metres, (deck[1] - from[1]) / metres];
  // How far along the straight way the plate is, and how close that way comes to it.
  const along = -(from[0] * dx + from[1] * dz);
  const miss = Math.hypot(from[0] + dx * along, from[1] + dz * along);
  if (along <= 0 || along >= metres || miss >= ROUND_PLATE - 1) return [deck];
  return [[Math.sign(deck[0]) * 13, -5], deck];
};

/** The whole jog to the on-deck circle, out of the dugout first if that is where it starts. */
const jogWay = (from: GroundPoint, lane: GroundPoint[], deck: GroundPoint): GroundPoint[] => [
  from,
  ...lane,
  ...jogIn(lane[lane.length - 1] ?? from, deck),
];

interface WalkUp {
  /** Where a jog in from the outfield ends and the walk begins. */
  jogTo: GroundPoint | null;
  route: GroundPoint[];
  /** Pauses beside the box before stepping in. */
  stops: boolean;
  /** Where the jog goes through on its way out of the dugout. */
  lane?: GroundPoint[];
}

/** How the next hitter gets from `from` to the box, picked up on the way if time is short. */
const planWalkUp = (
  from: GroundPoint,
  post: CastMember,
  seconds: number,
  { lane = [], edits = true }: { lane?: GroundPoint[]; edits?: boolean } = {},
): WalkUp => {
  const far = distance(from, post.at) > FAR;
  const jogTo = far ? waitingSpot(post.team === 1 ? 1 : 0) : null;
  const stops = seconds > STEP_IN + APPROACH;
  const walking = seconds - (stops ? STEP_IN : 0) - 0.6;
  const way = wayToBox(jogTo ?? lane[lane.length - 1] ?? from, post, stops);
  const route = jogTo ? way : [...lane.slice(0, -1), ...way];
  const reach = Math.max(0.5, walking) * WALK;
  if (!edits) return { jogTo, route, stops, lane: lane.slice(1, -1) };
  if (routeLength(route) > reach) return { jogTo: null, route: lastPart(route, reach), stops };
  const spare = walking - routeLength(route) / WALK;
  if (jogTo && spare < strollSeconds(routeLength(jogWay(from, lane.slice(1, -1), jogTo))))
    return { jogTo: null, route, stops };
  return { jogTo, route, stops, lane: lane.slice(1, -1) };
};

/** Time a hitter needs from `from` until the bat is up, with a practice swing or without. */
const walkUpSeconds = (
  from: GroundPoint,
  post: CastMember,
  { lane, swings }: { lane: GroundPoint[]; swings: boolean },
): number => {
  const { jogTo, route } = planWalkUp(from, post, Infinity, { lane });
  // Corners are rounded wide, which adds a little to the way.
  const jog = jogTo ? strollSeconds(routeLength(jogWay(from, lane.slice(1, -1), jogTo))) : 0;
  return jog + walkSeconds(routeLength(route) * 1.03) + (swings ? PRACTICE : 0) + STEP_IN + 0.1;
};

/** How long the field needs before a pitch may be thrown, if nobody is to be hurried. */
const secondsNeeded = (
  cast: ReturnType<typeof castFor>,
  { leaving }: ReturnType<typeof matchStage>,
  {
    kind,
    wayFrom,
    filesOut,
  }: {
    kind: PreKind;
    wayFrom: (member: CastMember) => Way;
    filesOut: (member: CastMember) => number | null;
  },
): number => {
  // Breaks between innings are long enough: a practice swing has to fit, not stretch them.
  const swings = kind !== "new_half";
  const arriving = cast.map((member) => {
    const { source, lane } = wayFrom(member);
    const metres = routeLength([source, ...lane, member.at]);
    const stays = roams(member) && metres < CLOSE_ENOUGH;
    const travel =
      member.role === "batter" && metres > 1
        ? walkUpSeconds(source, member, { lane: lane.length ? [source, ...lane] : [], swings })
        : strollSeconds(stays ? 0 : metres);
    return (filesOut(member) ?? SET_OFF) + travel + SETTLE;
  });
  const going = leaving.filter((p) => !isInDugout(p)).map((p) => exitSeconds(p) + 0.8);
  return Math.max(0, ...arriving, ...going);
};

/** Lets a hitter who is staying up fill the wait, and has them dug in by the deadline. */
const resetInBox = (
  batter: ActorDraft,
  post: { at: GroundPoint; yaw: number },
  { from, until, vary }: { from: number; until: number; vary: Cosmetic },
): void => {
  const back = until - batter.lasts("bat_step_in");
  const metres = distance(batter.where(0).at, post.at);
  if (metres > 0.3) {
    // Usually just outside the box since the last pitch.
    if (back > 0.2 && metres < 1) batter.play("bat_step_in", back, "bat_stance");
    else bring(batter, post, { start: 0.1, deadline: until });
    return;
  }
  const spare = until - from;
  if (vary.chance(0.65) && back > from + batter.lasts("bat_step_out") + 1) {
    batter.play("bat_step_out", from, "bat_rest");
    batter.play("bat_step_in", back, "bat_stance");
  } else if (spare > batter.lasts("bat_relax"))
    batter.play("bat_relax", from + vary.range(0, spare - batter.lasts("bat_relax")), "bat_stance");
};

/** The next hitter strolls up with the bat, gets ready beside the box and digs in. */
const comeToBat = (
  batter: ActorDraft,
  post: CastMember,
  {
    plan,
    start,
    deadline,
    waits,
  }: { plan: WalkUp; start: number; deadline: number; waits: boolean },
): void => {
  const { jogTo, route, stops, lane = [] } = plan;
  let t0 = start;
  if (jogTo) {
    const from = batter.where(start).at;
    const way = jogWay(from, lane, jogTo);
    t0 += strollSeconds(routeLength(way));
    batter.go({ t0: start, t1: t0, via: way.slice(1), then: "bat_rest" });
  }
  const latest = deadline - (stops ? STEP_IN : 0);
  // Corners are rounded wide, which adds a little to the way.
  if (waits) t0 = Math.max(t0, latest - walkSeconds(routeLength(route) * 1.03) - PRACTICE - 0.5);
  const t1 = Math.min(latest, t0 + walkSeconds(routeLength(route)));
  const via = route.slice(1);
  if (stops) {
    // Timing uses the reference stride. Once cast, shift the turn, straight approach and
    // stop together so the scaled step lands in the box without tightening the turn.
    const [x, z] = besideBox(post, batter.scale);
    const [oldX, oldZ] = via[via.length - 1];
    for (let i = Math.max(0, via.length - 3); i < via.length; i++) {
      via[i] = [via[i][0] + (x - oldX), via[i][1] + (z - oldZ)];
    }
  }
  batter.go({ t0, t1, via, yaw: post.yaw, gait: "bat_walk" });
  if (latest - t1 >= PRACTICE) batter.play("bat_loosen", t1 + 0.05, "bat_rest");
  if (stops) batter.play("bat_step_in", deadline - batter.lasts("bat_step_in"), "bat_stance");
};

/** Seconds a fielder needs to their position at the start of a half inning. */
const runOut = (metres: number): number => {
  return metres < 0.3 ? 0 : metres / (metres > 60 ? 6.2 : 4.9) + 0.6;
};

/** Where the first hitter waits while the pitcher warms up: beside the next one, not on them. */
const waitingSpot = (team: 0 | 1): GroundPoint => {
  const [x, z] = onDeckSpot(team);
  return [x + Math.sign(x) * 1.1, z - 2.1];
};

/** Where somebody comes from, and the points on the way before the last. */
interface Way {
  source: GroundPoint;
  lane: GroundPoint[];
}

interface AssembleOptions {
  stage: Stage | null;
  pacing: Exclude<Pacing, "instant">;
  /** Seconds until everyone is ready, where something else decides how long that takes. */
  wait?: number;
  /** The first time the home side takes the field, wherever its players come from. */
  begins?: boolean;
}

/** Seconds between two fielders getting up from the bench. */
const GETS_UP = 0.7;
/** Metres a second on the way out of the dugout, from a standing start. */
const THROUGH_THE_DOOR = 4.2;
/** Metres within which two hitters on their way are in each other's. */
const TOO_CLOSE = 1.1;
/** Longest the next hitter waits for the first one, seconds. */
const LETS_BY = 4;
const comeTogether = ({ track, arrival }: ActorDraft, first: ActorDraft): boolean => {
  for (let t = 0; t < arrival + 0.5; t += 0.1)
    if (distance(spotAt(track.path, t), spotAt(first.track.path, t)) < TOO_CLOSE) return true;
  return false;
};

/** Puts everyone the state calls for on the field, walking on from wherever they were. */
export const assemble = (
  draft: ScriptDraft,
  state: State,
  { stage, pacing, wait, begins }: AssembleOptions,
): Assembly => {
  const cast = castFor(state);
  const batterId = cast.find((m) => m.role === "batter")?.playerId ?? null;
  const kind = begins ? "first_pitch" : kindOf(state, stage, batterId);
  const vary = cosmeticFor(`pre:${state.pitchKey ?? 0}:${state.inning}:${batterId}`);
  // Joining a game already under way: everyone is simply at their posts.
  const inPlace = kind === "opening";
  const matched = matchStage(cast, stage ?? { players: [], holder: null });
  const { origins, leaving } = matched;
  // In a realistic broadcast the game waits for people. Shorter ones cut away and pick them up
  // farther along, so the field is just as clear when the pitch is thrown.
  const edits = pacing !== "realistic";
  // Someone who is out of sight already comes out in file like the others.
  for (const [role, { team, at }] of origins)
    if (team !== state.atBat && isBelow(at, team)) origins.delete(role);

  const runners = cast.filter(({ role }) => role.startsWith("runner"));
  const others = runners.flatMap(({ role, at }) => [at, origins.get(role)?.at ?? at]);
  const farthest = (a: CastMember, b: CastMember): number =>
    distance(wayIn(b.team!, b.role)[0], b.at) - distance(wayIn(a.team!, a.role)[0], a.at);
  // Between innings the pitcher comes out first, to have time to warm up. After them, whoever has
  // the farthest to go is in front.
  const goesFirst = ({ role }: CastMember): number => Number(BREAKS.has(kind) && role === "P");
  const fresh = cast
    .filter(({ role }) => !origins.has(role))
    .sort((a, b) => goesFirst(b) - goesFirst(a) || farthest(a, b));
  // Between innings the two coaches come out by the same doorway, in front of the hitters.
  const first = BREAKS.has(kind) ? 2 : 0;
  const inFile = (role: ActorRole): number =>
    first + (role === "on_deck" ? 0 : role === "batter" ? 1 : 2);
  /** From their seat, or out of the clubhouse in file, the next hitter in front of the first. */
  const wayFrom = ({ role, team, at }: CastMember): Way => {
    const origin = origins.get(role);
    if (inPlace || (origin && !isInDugout(origin))) return { source: origin?.at ?? at, lane: [] };
    const place = (): number => {
      if (team === state.atBat) return inFile(role);
      return fresh
        .filter((m) => doorFor(m.role) === doorFor(role) && m.team === team)
        .findIndex((m) => m.role === role);
    };
    const [source, ...lane] = origin
      ? [origin.at, ...wayFromSeat(origin.at, team!, role)]
      : wayOut(team!, role, place());
    return { source, lane: role === "batter" ? [...lane, waitingSpot(team!)] : lane };
  };

  const filing = fresh.filter(({ team }) => team !== state.atBat);
  /** When somebody who comes out in file sets off: never before whoever is in front of them. */
  const filesOut = ({ role, team }: CastMember): number | null => {
    if (origins.has(role) || inPlace) return null;
    if (team !== state.atBat) {
      const place = filing.filter((m) => doorFor(m.role) === doorFor(role));
      return edits ? null : 0.05 + 0.12 * place.findIndex((m) => m.role === role);
    }
    // A cut leaves no time to let the coaches go ahead: they are picked up farther along too.
    return (first && !edits ? AFTER_COACHES : 0.3) + 0.4 * (inFile(role) - first);
  };

  // There is no room to pass between the bench and the rail: whoever is nearest to the opening goes first.
  const fromDoor = ({ team, role }: CastMember): number =>
    distance(origins.get(role)!.at, wayIn(team!, role)[1]);
  const inTurn = cast
    .filter(({ role, team }) => {
      const origin = origins.get(role);
      return origin && team !== state.atBat && isInDugout(origin);
    })
    .sort((a, b) => fromDoor(a) - fromDoor(b));
  // Those in the clubhouse file out first, and whoever gets up comes to the opening after them.
  const lastOut = Math.max(
    0,
    ...filing.map(wayFrom).map(({ source, lane }) => routeLength([source, ...lane])),
  );
  const letsBy =
    inTurn.length && lastOut
      ? Math.max(0, GETS_UP + (lastOut - fromDoor(inTurn[0])) / THROUGH_THE_DOOR)
      : 0;
  /** Seconds a fielder waits for those who come out before them. */
  const waitsFor = (member: CastMember): number => {
    const place = inTurn.indexOf(member);
    return place >= 0 ? letsBy + place * GETS_UP : 0;
  };
  /** When the pitcher and the catcher are both out there. */
  const battery = (): number =>
    Math.max(
      ...cast
        .filter(({ role }) => role === "P" || role === "C")
        .map((member) => {
          const { source, lane } = wayFrom(member);
          const start = waitsFor(member) + (filesOut(member) ?? 0.4);
          return start + runOut(routeLength([source, ...lane, member.at]));
        }),
    );

  // With time to get loose, the side in the field doesn't dawdle on the way out.
  const runsOut = BREAKS.has(kind) && !edits;
  const usual = wait ?? LEAD_TIME[pacing][kind] * vary.range(0.9, 1.12);
  const ready =
    edits || inPlace
      ? usual
      : Math.max(
          usual,
          secondsNeeded(cast, matched, { kind, wayFrom, filesOut }),
          runsOut ? battery() + WARM_UP : 0,
        );
  let edited = false;
  let setAfterReturn = 0;
  for (const member of cast) {
    const origin = origins.get(member.role);
    const eager = runsOut && member.team !== state.atBat;
    const start =
      (eager ? waitsFor(member) : 0) +
      (filesOut(member) ?? vary.range(0.05, kind === "same_batter" || eager ? 0.4 : SET_OFF)) *
        Math.min(1, ready / 5);
    const runner = member.role.startsWith("runner");
    const deadline = Math.max(
      start + 0.4,
      ready - (runner ? 0.4 : SETTLE) * Math.min(1, ready / 5),
    );
    const seated = origin && isInDugout(origin);
    const { source, lane } = wayFrom(member);
    if (member.role === "P" && origin && !BREAKS.has(kind) && !inPlace && !seated) {
      const steps = distance(source, member.at);
      if (steps >= 0.3 && steps < BERTH * 2) {
        const cut = backToRubber(draft, member, origin, { start, deadline, edits });
        edited ||= cut;
        const pitcher = draft.get("P");
        // A full walk and turn leave no time for the ordinary idle planner.
        // With the ball back, a tired pitcher sometimes stops for breath
        // before reading the sign. Only the pre-pitch state can affect this.
        if (!edits && kind === "same_batter" && stage?.holder === "P") {
          const worn = weariness(state);
          const rest = cosmeticFor(`breath:${member.playerId}:${state.pitchKey}`);
          if (rest.chance(Math.min(worn, 0.5))) pitcher.play("pitch_spent", pitcher.arrival);
        }
        // The set can begin 0.4 s before ready. Leave room for the nod at real speed.
        const nod = !edits && stage?.holder === "P" ? pitcher.lasts("pitch_sign_nod") : 0;
        setAfterReturn = pitcher.arrival + nod + 0.4;
        continue;
      }
    }
    // During a pitching change the hitter may have wandered off, and walks up again.
    const staying =
      member.role === "batter" && kind === "same_batter" && distance(source, member.at) < 3;
    const plan =
      member.role === "batter" && !staying && !inPlace && distance(source, member.at) > 1
        ? planWalkUp(source, member, deadline - start, {
            lane: lane.length ? [source, ...lane] : [],
            edits,
          })
        : null;
    // Picked up on the way if time is short, and then perhaps past the dugout already.
    const whole = [source, ...lane, member.at];
    const [picked, ...still] = edits
      ? lastPart(whole, Math.max(0, deadline - start) * HUSTLE)
      : whole;
    const at = plan ? (plan.jogTo ? source : plan.route[0]) : picked;
    // Picked up along the way, someone is already facing where they go.
    const cutTo = distance(source, at) > 0.3;
    edited ||= distance(source, at) > EDITED;
    const next = plan && !plan.jogTo ? plan.route[1] : (still[0] ?? member.at);
    const going = inPlace ? member.yaw : yawToward(at, next);
    // Still facing the wrong way, with no time to turn before they have to run.
    // The feet cannot cross a turn that sharp, so the cut finds them already round.
    const carried = cutTo ? undefined : origin?.yaw;
    const leg = routeLength([at, ...still]);
    const seconds = Math.max(0.05, Math.min(deadline, start + strollSeconds(leg)) - start);
    const moved =
      runner && carried !== undefined ? travel([at, ...still], { t0: 0, t1: seconds }) : null;
    const keep =
      carried !== undefined &&
      (!runner ||
        !moved ||
        runKeepsFacing(carried, moved.keys[0].yaw ?? going, seconds, moved.topSpeed));
    const worn = runner ? origin?.equipment.earFlap : undefined;
    // He lobbed the ball back from down there, and the next pitch finds him as the last one left him.
    const crouched = !!origin?.crouched && member.role === "C" && !cutTo;
    const idle = crouched ? "catcher_crouch" : "stand";
    const enter = (): ActorDraft =>
      draft.add({
        ...member,
        equipment: worn ? { ...member.equipment, earFlap: worn } : member.equipment,
        at,
        yaw: (keep ? carried : undefined) ?? moved?.keys[0].yaw ?? going,
        idle: staying && distance(at, member.at) < 0.3 ? "bat_stance" : idle,
      });
    const actor = enter();
    const getsUp = crouched && (kind !== "same_batter" || distance(source, member.at) >= 0.3);
    if (getsUp) actor.play("catcher_rise", 0.2, "stand");
    if (staying) resetInBox(actor, member, { from: start + 0.5, until: deadline, vary });
    // The first hitter keeps clear of the plate while the pitcher warms up.
    else if (plan) comeToBat(actor, member, { plan, start, deadline, waits: runsOut });
    else if (eager)
      bring(actor, member, {
        start,
        deadline: start + runOut(routeLength([at, ...still])),
        others,
        lane: still.slice(0, -1),
      });
    else if (!inPlace) {
      const errand = {
        deadline,
        others: runner ? [] : others,
        near: roams(member) ? CLOSE_ENOUGH : undefined,
        lane: still.slice(0, -1),
      };
      bring(actor, member, { ...errand, start: getsUp ? Math.max(start, actor.idleFrom) : start });
      // In from the field, the next hitter lets the first one go by, rather than get to the circle
      // at the same time. Out of the dugout they come in file.
      const first =
        member.role === "on_deck" && origin && !seated ? draft.actors.get("batter") : undefined;
      let second = actor;
      for (let wait = 0.5; first && wait < LETS_BY && comeTogether(second, first); wait += 0.5) {
        second = enter();
        bring(second, member, { ...errand, start: start + wait });
      }
    }
  }
  // The side going off runs round the fielders already at their posts.
  const posted = BREAKS.has(kind)
    ? cast.filter((m) => m.team !== state.atBat).map((m) => m.at)
    : [];
  // Whoever comes out of the dugout has the opening to themselves for a moment too.
  const arrivals = new Map<string, number[]>();
  for (const { track } of draft.actors.values()) {
    if (track.team === null) continue;
    const doors = (["plate", "outfield"] as const).map((door) => ({
      door,
      inside: dugoutDoor(track.team!, door).inside,
    }));
    const out = track.path.find(
      ({ at }, i) =>
        i > 0 &&
        distance(track.path[0].at, at) > 0.1 &&
        doors.some(({ inside }) => distance(at, inside) < 1),
    );
    if (out) {
      const by = doors.reduce((best, one) =>
        distance(out.at, one.inside) < distance(out.at, best.inside) ? one : best,
      );
      const door = `${track.team} ${by.door}`;
      arrivals.set(door, [
        ...(arrivals.get(door) ?? []),
        ...[0, IN_TURN, 2 * IN_TURN].map((later) => out.t + later),
      ]);
    }
  }
  [...leaving]
    .sort((a, b) => exitSeconds(a) - exitSeconds(b))
    .forEach((player, index) => {
      const cut = sendOff(draft, player, {
        index,
        gone: ready * 0.94,
        edits,
        others: posted,
        arrivals,
      });
      edited ||= cut;
    });
  const masked = addUmpires(draft, stage, {
    ready,
    edits,
    waits: !BREAKS.has(kind),
    brushes: batterId !== null && plateDirt(state).due ? battingSide(state, batterId) : null,
  });
  if (!inPlace)
    keepApart(draft.actors.values(), {
      until: ready,
      // Replanning a continuing stride disturbs the foot already planted at the cut.
      movable: (role, motion) => motion !== "bat_walk" || (role !== "batter" && role !== "exit_0"),
    });
  const armed = returnBall(draft, stage, { kind, ready, pacing, cast, state, vary });
  const covered = cast.map((member) => {
    const { role } = member;
    const lies = !edits && !BREAKS.has(kind) && origins.get(role)?.gear;
    if (!lies) return 0;
    const busy =
      role === stage?.holder ? Math.max(0, thrownBackBy(draft, role)) : role === "P" ? armed : 0;
    return fetchGear(draft.get(role), lies, { post: member, from: busy });
  });
  const fetched = Math.max(...covered);
  if (fetched > 0)
    keepApart(draft.actors.values(), {
      until: fetched,
      // Only who fetches something goes round the others: they had their ways already.
      movable: (role) => Boolean(draft.actors.get(role)?.track.headgear),
    });
  const seen = { edited, after: stage?.shot, announced: stage?.announced };
  if (!BREAKS.has(kind))
    return {
      kind,
      ready: Math.max(ready, armed + 0.9, setAfterReturn, masked, ...covered),
      armed,
      moments: [],
      ...seen,
    };
  const posts = new Map(cast.map((member) => [member.role, member]));
  const occupied = state.baseLayout.some(Boolean);
  const crossing = coachCrosses(state.atBat, { ready, edits });
  const fieldwork = kind === "first_pitch" ? null : workBefore(state, { ready, pacing });
  return {
    kind,
    ready,
    fieldwork,
    ...seen,
    ...warmUp(draft, { ready, posts, occupied, crossing, vary }),
  };
};

/** When the catcher is done throwing the ball back, if he had it. */
const thrownBackBy = (draft: ScriptDraft, role: ActorRole): number => {
  const throws = draft
    .get(role)
    .track.segments.findLast(({ motion }) => /_(?:throw|toss)/.test(motion));
  return throws?.t1 ?? 0;
};

/** Seconds before an unhurried throw at which the thrower stops. */
const STOPS_BEFORE = 1.3;
/** Metres a ball needs to pass somebody, with the stride and the arm of whoever throws it. */
const ROOM = 1.6;
const LATER = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8];

/** Whoever walks back with the ball throws it once no runner stands between them and the mound. */
const clearRelease = (
  draft: ScriptDraft,
  { holder, flying, from }: { holder: ActorRole; flying: number; from: number },
): number => {
  const runners = [...draft.actors.values()].filter(({ track }) => track.role.startsWith("runner"));
  const pitcher = draft.get("P");
  const isClear = (release: number): boolean => {
    const a = draft.get(holder).where(Math.max(0, release - STOPS_BEFORE - 0.3)).at;
    const b = pitcher.where(release + flying).at;
    return runners.every((runner) => {
      const { at } = runner.where(release);
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const along = ((at[0] - a[0]) * dx + (at[1] - a[1]) * dz) / (dx * dx + dz * dz);
      const k = Math.min(1, Math.max(0, along));
      return distance(at, [a[0] + dx * k, a[1] + dz * k]) > ROOM;
    });
  };
  // Or else from where they belong, once they are there.
  const home = Math.max(from, draft.get(holder).idleFrom + 0.1 + STOPS_BEFORE);
  return LATER.map((wait) => from + wait).find(isClear) ?? home;
};

/** Seconds the umpire takes from the pitcher's line round the catcher, who has the ball. */
const GOES_ROUND = 0.7;

/** Metres a second of a throw back to the mound: a toss from close by, on a line from the outfield. */
const easyPace = (metres: number): number => Math.min(27, Math.max(21, 21 + (metres - 20) * 0.2));

/** Gets the ball back to the pitcher from whoever ended the last play with it. Says when. */
const returnBall = (
  draft: ScriptDraft,
  stage: Stage | null,
  {
    kind,
    ready,
    pacing,
    cast,
    state,
    vary,
  }: Pick<Assembly, "kind" | "ready"> & {
    pacing: Pacing;
    cast: ReturnType<typeof castFor>;
    state: State;
    vary: Cosmetic;
  },
): number => {
  const holder = kind === "same_batter" || kind === "new_batter" ? stage?.holder : null;
  if (!holder || holder === "P" || !draft.actors.has(holder) || ready < 2.4) {
    draft.hold(0, "P", "glove");
    return 0;
  }
  const celebrates =
    stage?.strikeout &&
    holder === "C" &&
    (state.outs === 1 || state.outs === 2) &&
    !state.baseLayout.some(Boolean);
  if (celebrates && kind === "new_batter" && pacing === "realistic") {
    const posts = new Map(cast.map((member) => [member.role, member]));
    const back = roundTheHorn(draft, { ready, posts, vary, retiredSide: stage.retiredSide });
    if (back !== null) return back;
  }
  const metres = distance(draft.get(holder).where(1).at, FIELDER_SPOTS.P);
  // Wait for the pitcher to finish walking back to the mound.
  const settled = draft.get("P").idleFrom;
  const flying = Math.max(0.6, metres / easyPace(metres));
  // The catcher keeps the ball while the umpire brushes the plate, and until he has gone round them.
  const swept =
    holder === "C" && draft.brushed ? draft.brushed.until + UMPIRE_LEAVES + GOES_ROUND : 0;
  const from = Math.max(1.5, settled + 0.8, swept);
  const release = clearRelease(draft, { holder, flying, from });
  const arrive = release + flying;
  if (arrive > ready - 0.8 && pacing !== "realistic") {
    draft.hold(0, "P", "glove");
    return 0;
  }
  draft.hold(0, holder, "throwing");
  draft.throwTo({ from: holder, to: "P", release, arrive, unhurried: true });
  // Throwing stops whoever was on the way back to their position; send them on again.
  const post = cast.find((member) => member.role === holder);
  if (!post) return arrive;
  const actor = draft.get(holder);
  const free = release + 0.9;
  const back = strollSeconds(distance(actor.where(free).at, post.at));
  const others = cast.filter(({ role }) => role.startsWith("runner")).map(({ at }) => at);
  bring(actor, post, { start: free, deadline: free + back, others });
  return Math.max(arrive, free + back);
};
