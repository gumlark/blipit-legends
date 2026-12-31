import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { bodyAt, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent, SubstitutionEvent } from "@feat/gameplay/context/playEvents";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import { behindRail, isBelow } from "../timeline/dugoutWay";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";
import type { Kinds } from "./games.testHelper";
import { distance, ended, label, pairsOf } from "./games.testHelper";

vi.setConfig({ testTimeout: 60_000 });

const FRAME = 0.1;
/** Metres anybody may cover between two frames: a sprint, and a little for the lean of the body. */
const JUMP = 1.2;

interface Seen {
  track: ActorTrack;
  t: number;
  at: GroundPoint;
  inPicture: boolean;
}
type Everybody = Map<string, Seen>;

/** Somebody who turns up, vanishes or jumps, with the places before and after. */
interface Oddity {
  who: string;
  before?: Seen;
  after?: Seen;
}

/** Where the body is drawn, which a slide or a delivery carries away from its root. */
const drawnAt = ({ track, t }: Seen): GroundPoint => {
  const [x, , z] = toWorld(sampleRoot(track, t), track.physique.height, bodyAt(track, t).pelvis);
  return [x, z];
};

const compare = (before: Everybody, after: Everybody): Oddity[] =>
  [...new Set([...before.keys(), ...after.keys()])].flatMap((who): Oddity[] => {
    const [a, b] = [before.get(who), after.get(who)];
    const { track } = (b ?? a)!;
    // The grounds crew has no team, and uses the steps of both dugouts.
    const sides = track.team !== null ? [track.team] : track.equipment.tool ? [0, 1] : [];
    const unseen = ({ at: [x, z] }: Seen): boolean =>
      sides.some((side) => isBelow([x, z], side as 0 | 1));
    if (a && b) {
      if (unseen(a) && unseen(b)) return [];
      const still = distance(a.at, b.at) < JUMP || distance(drawnAt(a), drawnAt(b)) < JUMP;
      return still ? [] : [{ who, before: a, after: b }];
    }
    // Behind the wall of the dugout nobody sees them come and go.
    if (unseen((b ?? a)!)) return [];
    return [{ who, before: a, after: b }];
  });

const everybody = (
  { actors }: PlayScript,
  t: number,
  look: (at: GroundPoint) => boolean,
): Everybody =>
  new Map(
    actors
      .filter(({ visible }) => t >= visible[0] && t <= visible[1])
      .map((track) => {
        const { at } = sampleRoot(track, t);
        return [
          `${track.team}:${track.playerId ?? track.role}`,
          { track, t, at, inPicture: look(at) },
        ];
      }),
  );

/** The plays that matter here: the last of a half inning, and those up to the next pitch. */
const roundTheBreaks = (events: PlayEvent[]): PlayEvent[] =>
  events.filter(
    (event, i) =>
      ("endsHalf" in event && event.endsHalf && !(event.kind === "pitch" && event.endsGame)) ||
      events[i - 1]?.battingTeam !== event.battingTeam ||
      events[i - 2]?.battingTeam !== event.battingTeam,
  );

/** Plays that follow each other, each lot starting with the end of a half inning. */
const byBreak = (events: PlayEvent[]): PlayEvent[][] => {
  const breaks: PlayEvent[][] = [];
  for (const event of events)
    if (!breaks.length || ("endsHalf" in event && event.endsHalf)) breaks.push([event]);
    else breaks[breaks.length - 1].push(event);
  return breaks;
};

/** The next hitter is replaced before the first pitch of every other half inning. */
const withPinchHitters = (events: PlayEvent[]): PlayEvent[] =>
  events.flatMap((event, i): PlayEvent[] => {
    const { before, battingTeam: team } = event;
    if (events[i - 1]?.battingTeam === team || event.inning % 2 || event.kind !== "pitch")
      return [event];
    const slot = before.batterIndex[team];
    const outId = before.lineupOrder[team][slot];
    const inId = before.rosterBench[team][0];
    if (!inId || !outId) return [event];
    const lineupOrder = before.lineupOrder.map((order, side) =>
      side === team ? order.map((id, n) => (n === slot ? inId : id)) : order,
    ) as typeof before.lineupOrder;
    const change: SubstitutionEvent = {
      kind: "pinch_hitter",
      seq: event.seq - 0.5,
      before,
      after: { ...before, lineupOrder },
      inning: event.inning,
      battingTeam: team,
      team,
      inId,
      outId,
    } as SubstitutionEvent;
    // The game goes on with the first hitter, so only what comes before the next pitch is judged.
    return [change, { ...event, before: { ...before, lineupOrder } }];
  });

interface Watching {
  pacing: "realistic" | "brisk" | "fast";
  fromStands: boolean;
  /** Seconds the game waits for a manager after each half inning. */
  waits?: number;
}

/** Goes through plays that follow each other, from the first to the last. */
const oddities = async (events: PlayEvent[], how: Watching): Promise<string[]> => {
  const { pacing, fromStands, waits = 0 } = how;
  const problems: string[] = [];
  const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
  const rig = new CameraRig(camera);
  const look = (at: GroundPoint): boolean => {
    const { x, y, z } = new Vector3(at[0], 1, at[1]).project(camera);
    return Math.abs(x) < 1 && Math.abs(y) < 1.1 && z < 1;
  };
  let stage: Stage | null = null;
  let before: Everybody | null = null;
  let picture = "";
  for (const event of events) {
    await takeTurn();
    const script = buildPlayScript(event, { stage, pacing, fromStands });
    const end = script.duration + ("endsHalf" in event && event.endsHalf ? waits : 0);
    for (let step = 0; step <= Math.ceil(end / FRAME); step += 1) {
      const t = Math.min(end, step * FRAME);
      rig.update({ script, time: t, replaying: false }, "auto", FRAME);
      camera.updateMatrixWorld();
      const shot = script.shots.filter((one) => one.t <= t).pop();
      const now = `${shot?.kind} ${camera.position.toArray().map(Math.round)}`;
      const after = everybody(script, t, look);
      // A cut to another picture may skip ahead; the same picture never. In a seat the eyes are
      // shut for a moment when it does.
      const looks = fromStands ? step > 0 || !script.skips : now === picture;
      if (before && looks)
        for (const { who, before: a, after: b } of compare(before, after))
          if (fromStands || a?.inPicture || b?.inPicture)
            problems.push(
              `${label(script, who, t)}: ${a?.track.role} ${a?.at.map(Math.round)} to ${b?.track.role} ${b?.at.map(Math.round)}`,
            );
      [before, picture] = [after, now];
    }
    // With all the time in the world nobody is picked up farther along.
    if (stage && pacing === "realistic" && script.skips)
      problems.push(`${label(script, "somebody", 0)}: skips ahead`);
    // And at any speed the side going off is behind the rail when the first pitch comes.
    if (event.kind === "pitch" && event.outcome !== "intentional_walk")
      for (const track of script.actors.filter(({ role }) => /^(exit|coach_off)_/.test(role))) {
        const { at } = sampleRoot(track, script.revealAt - 1);
        if (track.visible[1] > script.revealAt - 1 && !behindRail(at, track.team!))
          problems.push(`${label(script, track.role, script.revealAt - 1)}: still on the field`);
      }
    stage = stageAfter(script, end);
  }
  return problems;
};

const PACES = ["realistic", "brisk", "fast"] as const;
/** Each speed gets breaks of its own, so that together they show all of a game's. */
const shareOf = <T>(pacing: (typeof PACES)[number], all: T[]): T[] =>
  all.filter((_, i) => i % PACES.length === PACES.indexOf(pacing));

const inEach = async (stretches: PlayEvent[][], how: Watching): Promise<string[]> => {
  const problems: string[] = [];
  for (const events of stretches) problems.push(...(await oddities(events, how)));
  return problems;
};

/** Reported: between innings players vanish or pop up, and then walk on or off the field. */
it.each(PACES)(
  "nobody vanishes, pops up or jumps between innings, from a seat, %s",
  async (pacing) => {
    const breaks = shareOf(pacing, byBreak(roundTheBreaks(playGame(42).events)));
    expect(breaks.length).toBeGreaterThan(4);
    expect(await inEach(breaks, { pacing, fromStands: true })).toEqual([]);
  },
);

/** What a television picture may show besides the breaks. */
const ON_TELEVISION: Kinds = [
  [2, ended(/^(single|double|triple)$/)],
  [2, ended(/_out$|^(fielders_choice|double_play)$/)],
  [1, ended(/^homerun$/)],
  [1, ended(/^walk$/)],
  [1, ended(/^strikeout$/)],
  [2, ({ kind }) => kind === "steal" || kind === "pickoff"],
  [2, ({ kind }) => kind !== "pitch" && kind !== "steal" && kind !== "pickoff"],
];

it.each(PACES)("nobody vanishes, pops up or jumps in a television picture, %s", async (pacing) => {
  const { events } = playGame(42);
  // Seen from a seat, every break is watched above. Here a few do.
  const breaks = shareOf(pacing, byBreak(roundTheBreaks(events))).slice(-2);
  const plays = pairsOf(events, ON_TELEVISION);
  expect(await inEach([...breaks, ...plays], { pacing, fromStands: false })).toEqual([]);
});

it.each(PACES)(
  "nor when the game waits, or a hitter is replaced before a half inning, %s",
  async (pacing) => {
    const all = byBreak(withPinchHitters(roundTheBreaks(playGame(7).events)));
    const replaced = all.filter((one) => one.some(({ kind }) => kind === "pinch_hitter"));
    const breaks = shareOf(pacing, replaced);
    expect(breaks.length).toBeGreaterThan(1);
    expect(await inEach(breaks, { pacing, fromStands: true, waits: 9 })).toEqual([]);
  },
);

/** A game that goes to extra innings and ends with a run for the home team. */
const walkOff = (seed: number): PlayEvent[] => {
  for (let game = seed; ; game += 1) {
    const { events } = playGame(game);
    const last = events[events.length - 1];
    if (last.inning > 9 && last.battingTeam === 1 && last.after.score[1] > last.after.score[0])
      return events;
  }
};

/** Found in extra innings: teammates popped up in the dugout to celebrate, and losers vanished in it. */
it.each(PACES)("nor in extra innings and a walk-off, from a seat, %s", async (pacing) => {
  const events = walkOff(52);
  const late = byBreak(roundTheBreaks(events.filter(({ inning }) => inning >= 9)));
  const stretches = [...shareOf(pacing, late), events.slice(-3)];
  expect(await inEach(stretches, { pacing, fromStands: true })).toEqual([]);
});

/** Found in review: an intentional walk took the coaches along, and a whole break followed it. */
it.each(PACES)("an intentional walk is not the end of a half inning, %s", (pacing) => {
  const { events } = playGame(42);
  const walk = events.find(
    (event, i) =>
      event.kind === "pitch" && event.result === "walk" && events[i + 1]?.kind === "pitch",
  ) as PitchEvent;
  const next = events[events.indexOf(walk) + 1];
  const film = (event: PlayEvent, stage: Stage | null) => buildPlayScript(event, { stage, pacing });
  const start = stageAfter(film(events[events.indexOf(walk) - 1], null));
  const given = film({ ...walk, outcome: "intentional_walk" }, start);
  expect(given.actors.filter(({ role }) => role.startsWith("coach_"))).toHaveLength(2);
  const after = film(next, stageAfter(given));
  const usual = film(next, stageAfter(film(walk, start)));
  expect(after.cues.some((c) => c.kind === "booth" && c.beat === "half_break")).toBe(false);
  expect(after.revealAt).toBeLessThan(usual.revealAt + 4);
});
