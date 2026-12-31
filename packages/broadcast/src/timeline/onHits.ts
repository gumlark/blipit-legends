import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { BASES, distance, HOME } from "@blipit/scene3d/field/geometry";
import type { PitchEvent, RunnerMove } from "@feat/gameplay/context/playEvents";

/** What happens around a base hit, besides the hit: runners who try for more, and a ball nobody took. */

const HITS: ReadonlySet<PitchEvent["result"]> = new Set(["single", "double", "triple"]);

export const isHit = ({ result }: PitchEvent): boolean => HITS.has(result);

/** The runner who went from first to third on a single. */
export const firstToThird = (event: PitchEvent): RunnerMove | undefined =>
  event.result === "single"
    ? event.moves.find(({ from, to }) => from === 0 && to === 2)
    : undefined;

/** The engine's number for third base. */
const THIRD_BAG = 3;

/** Did a throw go to third on the play? */
export const throwToThird = ({ recorded }: PitchEvent): boolean =>
  (recorded?.steps ?? []).some((step) => step.type === "threw" && step.to === THIRD_BAG);

/** Somebody who was out on the bases on a hit. The batter keeps the hit all the same. */
export const outOnHit = (event: PitchEvent): RunnerMove | undefined =>
  isHit(event) ? event.moves.find(({ to }) => to === "out") : undefined;

/** Metres from a base within which a tag is made at that base. */
const AT_THE_BAG = 3;

/**
 * Where a runner was out: 0 to 2 for the bases, 3 for the plate, "between" when the picture shows
 * the tag far from all of them, and null when nobody knows. A tag has no base to its name in the
 * engine, so the runner's own track tells.
 */
export const whereOut = (
  { recorded }: PitchEvent,
  { playerId, outAt }: RunnerMove,
): 0 | 1 | 2 | 3 | "between" | null => {
  if (outAt !== undefined) return outAt;
  const step = recorded?.steps.find((s) => s.type === "out" && s.out.id === playerId);
  const track = recorded?.track;
  if (step?.type !== "out" || !track || playerId === null) return null;
  const i = track.who.indexOf(playerId);
  // The last out can come just after the last sample.
  const sample = Math.round((step.out.tick - track.from) / track.every);
  const row = track.rows[Math.min(sample, track.rows.length - 1)];
  if (i < 0 || !row) return null;
  const at: GroundPoint = [row[2 * i] / 100, row[2 * i + 1] / 100];
  const bag = [...BASES, HOME].findIndex((base) => distance(at, base) <= AT_THE_BAG);
  return bag < 0 ? "between" : (bag as 0 | 1 | 2 | 3);
};

/** Metres from the spot at which a fielder could still think it was his ball. */
const CLOSE = 8;
/** Metres that he came for it. */
const CAME = 2;
/** Two of them on the same side of the ball do not have it between them. */
const APART = Math.cos(Math.PI / 3);
/** Ticks in the air below which nobody had the time to go for it. */
const HANGS = 60;

/** A hit that came down between two fielders who were both going for it. */
export const fellBetween = (event: PitchEvent): boolean => {
  const { recorded, contact, before, battingTeam } = event;
  if (!isHit(event) || !recorded?.path || !recorded.track) return false;
  if (contact === "weak_grounder" || contact === "hard_grounder" || contact === "bunt")
    return false;
  const { path, track } = recorded;
  const { lands, points } = path;
  if (lands < HANGS || (path.leaves && path.leaves.tick <= lands)) return false;
  const down = points.find(([tick]) => tick >= lands) ?? points[points.length - 1];
  const row = track.rows[Math.round((lands - track.from) / track.every)];
  const first = track.rows[0];
  if (!down || !row || !first) return false;
  const [, x, , z] = down;
  const offence = new Set(before.lineupOrder[battingTeam]);
  const away = (cells: number[], i: number): [number, number] => [
    cells[2 * i] / 100 - x,
    cells[2 * i + 1] / 100 - z,
  ];
  const going = track.who.flatMap((id, i) => {
    if (offence.has(id)) return [];
    const [was, is] = [away(first, i), away(row, i)];
    const near = Math.hypot(...is);
    return near <= CLOSE && Math.hypot(...was) - near >= CAME ? [is] : [];
  });
  return going.some((a, i) =>
    going
      .slice(i + 1)
      .some((b) => a[0] * b[0] + a[1] * b[1] <= APART * Math.hypot(...a) * Math.hypot(...b)),
  );
};
