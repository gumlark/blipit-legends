import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { FIELDER_SPOTS, yawToward } from "@blipit/scene3d/field/geometry";
import type { LaneFronts } from "@blipit/scene3d/field/groundCare";
import {
  angleRound,
  BATTERS_BOX,
  dirtSpot,
  fromBox,
  LANES,
  MAT_BEHIND,
  OUTSIDE_BOX,
  PAST_ALL,
  STENCIL_AHEAD,
} from "@blipit/scene3d/field/groundCare";
import { LAYING } from "@blipit/scene3d/motion/clips/groundsWork";
import { draggedBehind } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, Fieldwork } from "@blipit/scene3d/timeline/types";

import { ActorDraft } from "./actorDraft";
import { wayOut } from "./dugoutWay";
import { routeLength } from "./route";

/**
 * Where the grounds crew goes, on a clock of its own that starts when the first of them sets off.
 * Every plan is always the same, so a script can join it at any moment, and so can the picture of
 * the dirt they leave behind.
 */

interface Boxing {
  track: ActorTrack;
  until: number;
}

export interface CrewPlan {
  tracks: readonly ActorTrack[];
  /** Seconds until the last of them is out of sight. */
  length: number;
  /** How far round the mats go, radians. */
  reach: number;
  /** Seconds between which the hose is on. */
  waters?: readonly [from: number, to: number];
  /** Who lays the chalk, one on each line, and until when. */
  chalks?: { tracks: readonly ActorTrack[]; until: number };
  /** The same for the runner's lane beside the first-base line. */
  lane?: { track: ActorTrack; until: number };
  /** Who chalks the batter's boxes toward first and third, and when they have lifted the stencil. */
  boxes?: readonly [Boxing, Boxing];
}

type Side = 1 | -1;
/** Metres from whoever pushes a cart to where the chalk comes out, just behind the front wheels. */
export const CART_AHEAD = 1.2;
const DEG = Math.PI / 180;

/** Metres a second with a mat behind, on the way with a hose, and behind the chalk cart. */
const PULLS = 5;
const JOGS = 4.6;
const CHALKS = 2.1;
const PUSHES_OFF = 2.8;
/** Seconds to full speed and back to a stand, on average. */
const UNDER_WAY = 0.7;
/** The one with the inner lanes goes first, and the other follows this much later. */
const FOLLOWS = 1;
/**
 * Both sides of the field don't move like one. Where they go as far as second base, the first pair
 * has turned round before the other gets there.
 */
const OTHER_SIDE = { drag: 0.45, stretch: 3 } as const;

/** Angles at which they come onto the dirt and leave it. */
const ENTERS = 12 * DEG;
const LEAVES = 11 * DEG;
/** Radians between two points on a lane. */
const ROUND = 7 * DEG;
/** The middle between the lanes out and the lanes back, round which they turn. */
const TURNS_ROUND = (LANES.outer[0] + LANES.inner[0]) / 2;
/** An ordinary break has time for the dirt round the corners, the seventh as far as second base. */
const REACH = { drag: 31 * DEG, stretch: 82 * DEG, setup: 45 * DEG } as const;

/** A spot by the foul line: metres along it from home, and metres outside it. */
const byLine = (side: Side, along: number, outside: number): GroundPoint => [
  side * Math.SQRT1_2 * (along + outside),
  Math.SQRT1_2 * (outside - along),
];

const teamAt = (side: Side): 0 | 1 => (side === 1 ? 1 : 0);
/** Up out of the dugout, by the opening near the plate. Backward, the way they leave. */
const wayUp = (side: Side): GroundPoint[] => [
  ...wayOut(teamAt(side), "coach_first"),
  byLine(side, 14, 11.5),
];

/** On the way back the lanes part round the middle infielders, who have taken their places by then. */
const ROOM_FOR_THEM = { at: 65 * DEG, wide: 9 * DEG, by: [-1.1, 2.6] } as const;
const backAt = (lane: 0 | 1, angle: number): number => {
  const { at, wide, by } = ROOM_FOR_THEM;
  return LANES.inner[lane] + by[lane] * Math.exp(-(((angle - at) / wide) ** 2));
};

/** Out along one lane, round, and back along the other. */
const lanes = (side: Side, lane: 0 | 1, reach: number): GroundPoint[] => {
  const steps = Math.ceil((reach - ENTERS) / ROUND);
  const angles = Array.from({ length: steps }, (_, i) => i / steps);
  const half = (LANES.outer[lane] - LANES.inner[lane]) / 2;
  const turn = [1, 2, 3, 4, 5].map((k): GroundPoint => {
    const round = (k * Math.PI) / 6;
    const angle = reach + (half * Math.sin(round)) / TURNS_ROUND;
    return dirtSpot(side, TURNS_ROUND + half * Math.cos(round), angle);
  });
  return [
    ...angles.map((k) => dirtSpot(side, LANES.outer[lane], ENTERS + (reach - ENTERS) * k)),
    dirtSpot(side, LANES.outer[lane], reach),
    ...turn,
    ...[...angles, 1].map((k) => {
      const angle = reach - (reach - LEAVES) * k;
      return dirtSpot(side, backAt(lane, angle), angle);
    }),
  ];
};

const personAt = (
  n: number,
  at: GroundPoint,
  { yaw, tool }: { yaw: number; tool: NonNullable<ActorTrack["equipment"]["tool"]> },
): ActorDraft =>
  new ActorDraft(
    {
      role: `crew_${n}`,
      team: null,
      playerId: null,
      at,
      yaw,
      side: "R",
      equipment: { glove: "none", head: "cap", tool },
      idle: "stand",
    },
    { height: 1, heavy: 0, lean: 0, power: 0 },
  );

/** Two mats on each side of the field, from the first step until the last of them is gone. */
const dragging = (
  reach: number,
  { from, other = OTHER_SIDE.drag }: { from: number; other?: number },
): ActorTrack[] =>
  ([1, -1] as const).flatMap((side, i) =>
    ([1, 0] as const).map((lane, place) => {
      const up = wayUp(side);
      const way = [
        ...up,
        byLine(side, 24, 10),
        byLine(side, 37, lane ? 7 : 8),
        ...lanes(side, lane, reach),
        byLine(side, 29, 7),
        byLine(side, 22, 10),
        ...[...up].reverse(),
      ];
      const person = personAt(2 * i + place, way[0], {
        yaw: yawToward(way[0], way[1]),
        tool: "mat",
      });
      const t0 = from + place * FOLLOWS + i * other;
      const t1 = t0 + UNDER_WAY + routeLength(way) / PULLS;
      person.go({ t0, t1, via: way.slice(1), gait: "crew_pull" });
      person.track.visible = [t0, t1];
      return person.track;
    }),
  );

/** Everything before a game takes this long. Whoever tunes in later sees the end of it. */
const SETUP = 38;
/** The hose is gone this long before the end, so that the way in is free for the others. */
const HOSE_AWAY = 4.6;
/** On the grass behind the mound, with second base in front of the nozzle. */
const WATERS_FROM: GroundPoint = [4.5, -27.5];
const WATERED: GroundPoint = [0, FIELDER_SPOTS["2B"][1] - 4];
/** Metres from home at which a line begins to be laid, and at which it ends. */
const CHALK = [26.8, 2.75] as const;
/** The mats are on their way by then, and nobody has laid any chalk yet. */
const CHALK_BEGINS = 15.4;

const watering = (): Required<Pick<CrewPlan, "waters">> & { track: ActorTrack } => {
  const way: GroundPoint[] = [...wayUp(1).slice(0, 4), [12.5, -3], [9, -15], WATERS_FROM];
  const person = personAt(4, way[0], { yaw: yawToward(way[0], way[1]), tool: "hose" });
  const seconds = UNDER_WAY + routeLength(way) / JOGS;
  person.go({
    t0: 0,
    t1: seconds,
    via: way.slice(1),
    yaw: yawToward(WATERS_FROM, WATERED),
    gait: "crew_pull",
  });
  const back = [...way].reverse().slice(1);
  const from = person.arrival;
  // Turning round takes a moment more than coming did.
  const gone = SETUP - HOSE_AWAY;
  const to = gone - seconds - 1.2;
  person.loop("crew_hose", from);
  const set = person.face(to, back[0]);
  person.loop("stand", to);
  person.go({ t0: set, t1: gone, via: back, gait: "crew_pull" });
  person.track.visible = [0, gone];
  return { track: person.track, waters: [from, to] };
};

/** Both lines at once, from the bases to home. */
const chalking = (): Required<Pick<CrewPlan, "chalks">> => {
  const [first, third] = [chalkingLine(1), chalkingLine(-1)];
  return {
    chalks: { tracks: [first.track, third.track], until: Math.max(first.until, third.until) },
  };
};

const chalkingLine = (side: Side): { track: ActorTrack; until: number } => {
  const [from, to] = CHALK.map((along) => byLine(side, along, 0));
  // Round in a small bend, clear of whoever is at the boxes.
  const off = [byLine(side, 2.8, 1.7), ...[...wayUp(side).slice(0, 4)].reverse()];
  const person = personAt(side === 1 ? 5 : 6, from, { yaw: yawToward(from, to), tool: "cart" });
  const t0 = CHALK_BEGINS;
  const leaves = t0 + UNDER_WAY + (CHALK[0] - CHALK[1]) / CHALKS;
  // Into the dugout in turn with those who come back with the mats.
  const later = side === 1 ? 0 : OTHER_SIDE.drag;
  const gone = leaves + UNDER_WAY + routeLength([to, ...off]) / PUSHES_OFF + later;
  person.go({ t0, t1: leaves, via: [to], gait: "crew_cart" });
  person.go({ t0: leaves, t1: gone, via: off, gait: "crew_cart" });
  person.track.visible = [0, gone];
  return { track: person.track, until: leaves };
};

/** The runner's lane goes from the bag halfway home, three feet outside the line. */
const LANE = { outside: 0.914, ends: 13.72 + CART_AHEAD, begins: CHALK_BEGINS + 0.9 } as const;
const chalkingLane = (): Required<CrewPlan>["lane"] => {
  const [from, to] = [CHALK[0], LANE.ends].map((along) => byLine(1, along, LANE.outside));
  const person = personAt(9, from, { yaw: yawToward(from, to), tool: "cart" });
  const until = LANE.begins + UNDER_WAY + (CHALK[0] - LANE.ends) / CHALKS;
  const off = [...wayUp(1)].reverse();
  const gone = until + UNDER_WAY + routeLength([to, ...off]) / PUSHES_OFF;
  person.go({ t0: LANE.begins, t1: until, via: [to], gait: "crew_cart" });
  person.go({ t0: until, t1: gone, via: off, gait: "crew_cart" });
  person.track.visible = [0, gone];
  return { track: person.track, until };
};

/** When the chalk is all the way round each of the batter's boxes: one after the other. */
const BOXED = { first: 24.6, third: 14.6 } as const;
/** Seconds to turn round beside a box. */
const TURNS = 0.6;
/** Metres a second beside a line that they chalk by hand. */
const STROLLS = 1.05;

/** Once round a batter's box outside the frame, which is on the left all the way. */
const roundTheBox = (side: Side): GroundPoint[] => {
  const [wide, long] = BATTERS_BOX.half;
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const bends = corners.flatMap(([x, y], k) =>
    [0, 1, 2, 3].map((step): GroundPoint => {
      const angle = ((k + step / 3) * Math.PI) / 2;
      const [u, v] = [Math.cos(angle) * OUTSIDE_BOX, Math.sin(angle) * OUTSIDE_BOX];
      return fromBox(side, [x * wide + u, y * long + v]);
    }),
  );
  return [...bends, fromBox(side, [STENCIL_AHEAD, 0])];
};

/** Lays a stencil down, goes round it with the chalk, and takes it away. */
const boxing = (n: number, side: Side, chalked: number): { track: ActorTrack; until: number } => {
  const spot = fromBox(side, [STENCIL_AHEAD, 0]);
  const facing = (-side * Math.PI) / 2;
  const way = [...wayUp(side), byLine(side, 5, 4)];
  const round = roundTheBox(side);
  const starts = chalked - UNDER_WAY - routeLength([spot, ...round]) / STROLLS;
  const lays = starts - LAYING.seconds - TURNS;
  const there = lays - TURNS;
  const walks = UNDER_WAY + routeLength([...way, spot]) / JOGS;
  const t0 = there - walks;
  // Whoever has the first box is out there from the start.
  const waits = t0 < 0;
  const person = personAt(n, waits ? spot : way[0], {
    yaw: waits ? facing : yawToward(way[0], way[1]),
    tool: "stencil",
  });
  if (!waits)
    person.go({ t0, t1: there, via: [...way.slice(1), spot], yaw: facing, gait: "crew_carry" });
  person.face(person.play("crew_lay", lays), yawToward(spot, round[0]));
  person.go({ t0: starts, t1: chalked, via: round, yaw: facing, gait: "crew_chalk" });
  const until = person.play("crew_lift", chalked + TURNS);
  const gone = until + 0.5 + walks;
  person.go({ t0: until, t1: gone, via: way.reverse(), gait: "crew_carry" });
  person.track.visible = [Math.max(0, t0), gone];
  return { track: person.track, until };
};

const planned = new Map<Fieldwork["kind"], CrewPlan>();
export const crewPlan = (kind: Fieldwork["kind"]): CrewPlan => {
  let plan = planned.get(kind);
  if (!plan) {
    const reach = REACH[kind];
    const pulls = dragging(reach, {
      from: 0,
      other: OTHER_SIDE[kind === "stretch" ? "stretch" : "drag"],
    });
    const length = Math.max(...pulls.map(({ visible }) => visible[1]));
    plan = { tracks: pulls, length, reach };
    if (kind === "setup") {
      const { track, waters } = watering();
      const { chalks } = chalking();
      const boxes = [boxing(7, 1, BOXED.first), boxing(8, -1, BOXED.third)] as const;
      const lane = chalkingLane();
      const drags = dragging(reach, { from: SETUP - length });
      const tracks = [
        ...drags,
        track,
        ...chalks.tracks,
        lane.track,
        ...boxes.map((box) => box.track),
      ];
      plan = { tracks, length: SETUP, reach, waters, chalks, lane, boxes };
    }
    planned.set(kind, plan);
  }
  return plan;
};

const NOT_YET = -1;
/** Seconds into a plan at which a mat is halfway round from its lane out to its lane back. */
const turnsAt = new WeakMap<ActorTrack, number>();
const turnOf = (track: ActorTrack): number => {
  let turn = turnsAt.get(track);
  if (turn === undefined) {
    const [t0, t1] = track.visible;
    let farthest = -Infinity;
    turn = t0;
    for (let t = t0; t < t1; t += 0.05) {
      const angle = angleRound(draggedBehind(track, t, MAT_BEHIND).at);
      if (angle > farthest) [farthest, turn] = [angle, t];
    }
    turnsAt.set(track, turn);
  }
  return turn;
};

/** How far the mats have come after so many seconds of a plan. */
export const matsAt = (plan: CrewPlan, seconds: number): readonly [LaneFronts, LaneFronts] => {
  const [first, third] = [0, 2].map((n): LaneFronts => {
    // The first of a pair has the lanes nearer to each other, so the innermost is the other's.
    const [wide, tight] = [plan.tracks[n + 1], plan.tracks[n]].map((track): [number, number] => {
      const angle = angleRound(draggedBehind(track, seconds, MAT_BEHIND).at);
      return seconds < turnOf(track)
        ? [Math.max(NOT_YET, Math.min(angle, plan.reach)), PAST_ALL]
        : [PAST_ALL, angle > plan.reach ? PAST_ALL : Math.max(NOT_YET, angle)];
    });
    return [wide[0], tight[0], tight[1], wide[1]];
  });
  return [first, third];
};
