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
