/**
 * What changed from one state to the next, small enough to send between threads. States are never
 * changed in place, so whatever is still the same object needs no look inside, and stays the same
 * object on the other side.
 */

const SAME = 0;
/** One part of a state: as it was, written out, or its own parts and those of the old one. */
export type Patch =
  | typeof SAME
  | { is: unknown }
  | { parts: Record<string, Patch>; keys?: string[] }
  | {
      /** So many of the old items are still in front. */
      kept: number;
      /** Then come these: an old item by its place, or a new one. */
      rest: (number | Patch)[];
    };

const isPlain = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  // Not compared with `Object.prototype`, since a copy may come from another window's.
  return proto === null || Object.getPrototypeOf(proto) === null;
};

/** The parts that several places share are written once, and shared again when they are read. */
export const patcher = () => {
  const written = new Map<unknown, Map<unknown, Patch>>();

  const listed = (was: readonly unknown[], now: readonly unknown[]): Patch => {
    let kept = 0;
    while (kept < was.length && kept < now.length && Object.is(was[kept], now[kept])) kept++;
    const places = new Map(was.map((item, i) => [item, i]));
    const rest = now.slice(kept).map((item, i): number | Patch => {
      const place = typeof item === "object" && item !== null ? places.get(item) : undefined;
      // Zero would read as an item that stayed in its place.
      if (place !== undefined) return place + 1;
      return kept + i < was.length ? changes(was[kept + i], item) : { is: item };
    });
    return { kept, rest };
  };

  const named = (was: Record<string, unknown>, now: Record<string, unknown>): Patch => {
    const keys = Object.keys(now);
    const before = Object.keys(was);
    const parts: Record<string, Patch> = {};
    for (const key of keys)
      if (!Object.is(was[key], now[key]) || !Object.hasOwn(was, key))
        parts[key] = changes(was[key], now[key]);
    const moved = keys.length !== before.length || keys.some((key, i) => key !== before[i]);
    return moved ? { parts, keys } : { parts };
  };

  const changes = (was: unknown, now: unknown): Patch => {
    if (Object.is(was, now)) return SAME;
    const lists = Array.isArray(was) && Array.isArray(now);
    if (!lists && !(isPlain(was) && isPlain(now))) return { is: now };
    let from = written.get(was);
    if (!from) written.set(was, (from = new Map()));
    const known = from.get(now);
    if (known !== undefined) return known;
    const patch = lists
      ? listed(was, now)
      : named(was as Record<string, unknown>, now as Record<string, unknown>);
    from.set(now, patch);
    return patch;
  };
  return changes;
};

/** Reads what a `patcher` wrote. Use one reader for all that was written with one patcher. */
export const patchReader = () => {
  const read = new Map<Patch, unknown>();

  const applied = (was: unknown, patch: Patch): unknown => {
    if (patch === SAME) return was;
    if ("is" in patch) return patch.is;
    if (read.has(patch)) return read.get(patch);
    let now: unknown;
    if ("rest" in patch) {
      const old = was as readonly unknown[];
      now = [
        ...old.slice(0, patch.kept),
        ...patch.rest.map((item, i) =>
          typeof item === "number" && item > 0
            ? old[item - 1]
            : applied(old[patch.kept + i], item as Patch),
        ),
      ];
    } else {
      const old = was as Record<string, unknown>;
      const { parts, keys = Object.keys(old) } = patch;
      now = Object.fromEntries(
        keys.map((key) => [
          key,
          Object.hasOwn(parts, key) ? applied(old[key], parts[key]) : old[key],
        ]),
      );
    }
    read.set(patch, now);
    return now;
  };
  return applied;
};
