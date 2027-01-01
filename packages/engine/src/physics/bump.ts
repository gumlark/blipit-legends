import type {
  Ballpark,
  BodyMeasurements,
  FielderNow,
  GroundSpot,
  PlayerId,
  RunnerNow,
} from "../contract";
import { clamp, hypot } from "../math";
import { TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { LEG, onPath } from "./field";
import { CLEAR } from "./giveWay";
import { roundBag } from "./move";
import { insidePark, wallForContact } from "./park";
import { crossingFirst, slidePoint } from "./slide";

/** Somebody's trunk from above, for when he runs into somebody. */
export interface Trunk {
  mass: number;
  /** Metres from the middle to where bones and muscle begin, and of soft tissue around them. */
  core: number;
  soft: number;
}

/**
 * Half of a ribcage's breadth and depth, averaged, at 183 cm and 84 kg, as in the body that Rapier
 * runs (bodyRig.ts). The soft layer is an estimate.
 */
const [CORE, SOFT, BELLY] = [0.155, 0.045, 0.06];

export const trunkOf = (fit: BodyMeasurements = {}): Trunk => {
  const { heightCm, weightKg } = fit;
  const size = heightCm && heightCm > 0 && Number.isFinite(heightCm) ? heightCm / 183 : 1;
  const mass = weightKg && weightKg > 0 && Number.isFinite(weightKg) ? weightKg : 84;
  const width = clamp(Math.sqrt(mass / 84 / size), 0.8 * size, 1.25 * size);
  const softness = fit.softness ?? 0;
  return {
    mass,
    core: CORE * width,
    soft: SOFT * width + BELLY * (Number.isFinite(softness) ? softness : 0),
  };
};

/** Where a runner is: on the base path, or as far beside it as he stepped or was pushed. */
export const runnerSpot = (r: Readonly<RunnerNow>, along = r.along): GroundSpot => {
  if (r.slide) return slidePoint(r.slide);
  const [x, z] = onPath(Math.min(along, 4 * LEG));
  return r.aside ? [x + r.aside.x, z + r.aside.z] : [x, z];
};

const HEADINGS = [0, 1, 2, 3].map((leg): GroundSpot => {
  const [from, to] = [onPath(leg * LEG), onPath((leg + 1) * LEG)];
  return [(to[0] - from[0]) / LEG, (to[1] - from[1]) / LEG];
});
// On the corner itself, take the leg he is moving onto.
const legIndex = (along: number, backwards: boolean) =>
  clamp(backwards ? Math.ceil(along / LEG) - 1 : Math.floor(along / LEG), 0, 3);

/** Which way the base path goes where he is, a metre long. */
export const headingOf = (along: number, backwards = false): Readonly<GroundSpot> =>
  HEADINGS[legIndex(along, backwards)]!;

/** Metres between two middles beyond which not even the two widest touch. */
const FAR = 2;
/** True when any two are so near that they could touch. Asked in every tick, so it is quick. */
export const anyNear = (spots: readonly GroundSpot[]): boolean => {
  for (let i = 1; i < spots.length; i++) {
    const [x, z] = spots[i]!;
    for (let k = 0; k < i; k++) {
      const other = spots[k]!;
      if (Math.abs(other[0] - x) < FAR && Math.abs(other[1] - z) < FAR) return true;
    }
  }
  return false;
};

/** GUESS: how hard a runner at speed pushes to the side, m/s², and how fast he then goes sideways. */
const [SHIFTS, SIDEWAYS] = [5, 2.5];
/** Metres a runner leaves his line at most. The rules allow three feet when somebody has the ball. */
const WIDEST = 0.9;
/** Seconds ahead for which he looks. */
const LOOKS = 1;

/** One tick in which a runner steps around those who play the ball, or gets back to his line. */
export const sidestep = (r: RunnerNow, inTheWay: readonly FielderNow[]): void => {
  const at = runnerSpot(r);
  const [ux, uz] = headingOf(r.along, r.pace < 0);
  const way = r.pace < 0 ? -1 : 1;
  const pace = Math.abs(r.pace);
  const next = way > 0 ? (r.touched + 1) * LEG - r.along : r.along - r.touched * LEG;
  // He still has to touch first with his foot, and to be on his line for a slide elsewhere.
  const room = r.from === 0 && r.touched === 0 ? 0.35 + next * 0.1 : (next - 4) * 0.3;
  const widest = clamp(room, 0, WIDEST);
  let across = 0;
  for (const f of pace > 2 ? inTheWay : []) {
    const [dx, dz] = [f.x - at[0], f.z - at[1]];
    const ahead = (dx * ux + dz * uz) * way;
    const closing = pace - (f.vx * ux + f.vz * uz) * way;
    if (ahead < 0 || closing < 0.5 || ahead > closing * LOOKS) continue;
    const then = dz * ux - dx * uz + ((f.vz * ux - f.vx * uz) * ahead) / closing;
    const lacks = CLEAR + 0.1 - Math.abs(then);
    if (lacks > 0) across = (then > 0 ? -1 : 1) * lacks;
  }
  if (!r.aside && across === 0) return;
  const now = r.aside ?? { x: 0, z: 0, vx: 0, vz: 0 };
  const beside = now.z * ux - now.x * uz;
  const goal = across === 0 ? 0 : clamp(beside + across, -widest, widest);
  const [wantX, wantZ] = [(-uz * goal - now.x) * 4, (ux * goal - now.z) * 4];
  const fast = hypot(wantX, wantZ);
  const share = fast > SIDEWAYS ? SIDEWAYS / fast : 1;
  const [ax, az] = [wantX * share - now.vx, wantZ * share - now.vz];
  const change = hypot(ax, az);
  const part = change > SHIFTS / TICKS ? SHIFTS / TICKS / change : 1;
  const [vx, vz] = [now.vx + ax * part, now.vz + az * part];
  const [x, z] = [now.x + vx / TICKS, now.z + vz / TICKS];
  if (goal === 0 && hypot(x, z) < 0.01 && hypot(vx, vz) < 0.1) delete r.aside;
  else r.aside = { x, z, vx, vz };
};

type Person =
  | { who: FielderNow; trunk: Trunk }
  | { who: RunnerNow; trunk: Trunk; before: number; start?: GroundSpot; plantAt?: number };
/** Somebody who was pushed in this tick, by how many m/s, and who did it. */
export interface Bump {
  who: FielderNow | RunnerNow;
  by: PlayerId;
  change: number;
  /** The change with its direction. */
  push: GroundSpot;
}

const isRunner = (p: Person): p is Extract<Person, { before: number }> => "before" in p;

/** Whoever touches somebody else in this tick is where Rapier puts him, and as fast. */
export const bump = (
  physics: Pick<BatPhysics, "jostle">,
  people: readonly Person[],
  onBag: (r: RunnerNow) => boolean,
  park?: Ballpark,
): Bump[] => {
  if (!physics.jostle) return [];
  const spots = people.map(
    (p): GroundSpot => (isRunner(p) ? runnerSpot(p.who) : [p.who.x, p.who.z]),
  );
  const wide = people.map(({ trunk }) => trunk.core + trunk.soft);
  // A planted runner still had an approach. Use the measured pre-step
  // position and the portion of the tick spent moving, including a sidestep.
  const plants = people.map((p) =>
    isRunner(p) && p.start && p.plantAt !== undefined && p.plantAt > 0
      ? Math.min(p.plantAt, 1)
      : undefined,
  );
  const span = plants.map((plant) => plant ?? 1);
  const motion = people.map((p, i): GroundSpot => {
    if (!isRunner(p)) return [p.who.vx, p.who.vz];
    if (p.start) {
      const scale = TICKS / span[i]!;
      return [(spots[i]![0] - p.start[0]) * scale, (spots[i]![1] - p.start[1]) * scale];
    }
    const [ux, uz] = headingOf(p.before, p.who.along < p.before || p.who.pace < 0);
    const pace = onBag(p.who) && !crossingFirst(p.who, p.before) ? 0 : p.who.pace;
    return [ux * pace + (p.who.aside?.vx ?? 0), uz * pace + (p.who.aside?.vz ?? 0)];
  });
  // Only cull pairs separated throughout the tick. Look back from the
  // endpoints along the same velocities we pass to Rapier. The solver
  // alone reports whether anybody was pushed and by whom.
  const closeDuringTick = (a: number, b: number) => {
    const dx = spots[a]![0] - spots[b]![0];
    const dz = spots[a]![1] - spots[b]![1];
    // With two different stopping times the relative path has a corner.
    // Cull only beyond the distance both can travel. Rapier checks each leg.
    if (span[a] !== 1 || span[b] !== 1) {
      const travel = (hypot(...motion[a]!) * span[a]! + hypot(...motion[b]!) * span[b]!) / TICKS;
      return hypot(dx, dz) <= wide[a]! + wide[b]! + travel;
    }
    const vx = motion[a]![0] - motion[b]![0];
    const vz = motion[a]![1] - motion[b]![1];
    const square = vx * vx + vz * vz;
    const back = square ? clamp((dx * vx + dz * vz) / square, 0, 1 / TICKS) : 0;
    return hypot(dx - vx * back, dz - vz * back) <= wide[a]! + wide[b]!;
  };
  const bumps: Bump[] = [];
  const done = new Set<number>();
  for (let i = 0; i < people.length; i++) {
    if (done.has(i)) continue;
    // Everyone who touches him, or touches somebody who does.
    const group = [i];
    for (const a of group)
      for (let b = 0; b < people.length; b++) {
        if (group.includes(b) || done.has(b) || (isRunner(people[a]!) && isRunner(people[b]!)))
          continue;
        if (closeDuringTick(a, b)) group.push(b);
      }
    if (group.length < 2) continue;
    // The first collision may send an initially stationary player into
    // another. Include the nearby chain once a real sweep needs a solve.
    // The same broad phase as anyNear keeps distant players out. Rapier
    // decides if a second contact and any impulse actually occur.
    for (const a of group)
      for (let b = 0; b < people.length; b++) {
        if (done.has(b) || group.includes(b) || (isRunner(people[a]!) && isRunner(people[b]!)))
          continue;
        const [x, z] = spots[a]!;
        if (hypot(x - spots[b]![0], z - spots[b]![1]) < FAR) group.push(b);
      }
    group.sort((a, b) => a - b);
    for (const g of group) done.add(g);
    const velocities = group.map((g) => motion[g]!);
    const starts = group.map(
      (g, k): GroundSpot => [
        spots[g]![0] - (velocities[k]![0] * span[g]!) / TICKS,
        spots[g]![1] - (velocities[k]![1] * span[g]!) / TICKS,
      ],
    );
    const after = physics.jostle(
      group.map((g, k) => ({
        ...people[g]!.trunk,
        at: starts[k]!,
        velocity: velocities[k]!,
        ...(plants[g] !== undefined && { plant: span[g]! / TICKS }),
        wall: isRunner(people[g]!) ? undefined : wallForContact(spots[g]!, park),
      })),
      1 / TICKS,
    );
    group.forEach((g, k) => {
      const p = people[g]!;
      const { at, velocity, by: partner } = after[k]!;
      // The solver rounds to single precision. A near miss must not change
      // an untouched player's path, pace or identity in the play log.
      if (partner === null) return;
      const [vx, vz] = velocity;
      const push: GroundSpot = after[k]!.push ?? [vx - velocities[k]![0], vz - velocities[k]![1]];
      const change = hypot(...push);
      const by = people[group[partner]!]!.who.id;
      if (change > 0) bumps.push({ who: p.who, by, change, push });
      if (!isRunner(p)) {
        // Remove solver slop against the exact park shape, including corners.
        [p.who.x, p.who.z] = insidePark(at, park);
        [p.who.vx, p.who.vz] = velocity;
        return;
      }
      const r = p.who;
      const leg = legIndex(p.before, r.along < p.before || r.pace < 0);
      const [ux, uz] = HEADINGS[leg]!;
      const through = crossingFirst(r, p.before);
      const stopped = onBag(r) && !through;
      // Keep a credited first without snapping the runner to the centre.
      // The offset records displacement from that stride, including a shove.
      if (!stopped && !through) {
        const gone = (at[0] - starts[k]![0]) * ux + (at[1] - starts[k]![1]) * uz;
        const backTo = r.mustReturn ? r.from : r.touched;
        r.along = clamp(p.before + gone, Math.max(leg, backTo) * LEG, (leg + 1) * LEG - 0.001);
      }
      // Forward motion goes into pace once. Only the residual velocity
      // should carry over to the next sidestep.
      const pace = stopped ? 0 : clamp(vx * ux + vz * uz, through ? 0 : -r.speed, r.speed);
      if (!stopped) r.pace = through && r.along === LEG ? roundBag(pace, r.quick) : pace;
      const line = onPath(Math.min(r.along, 4 * LEG));
      r.aside = {
        x: at[0] - line[0],
        z: at[1] - line[1],
        vx: vx - ux * pace,
        vz: vz - uz * pace,
      };
    });
  }
  return bumps;
};
