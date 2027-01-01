import { describe, expect, it } from "vitest";

import { patcher, patchReader } from "./patch";

/** What the other side makes of it, when everything between the two is copied. */
const sent = <T>(was: T, now: T): T => {
  const patch = structuredClone(patcher()(structuredClone(was), now));
  return patchReader()(was, patch) as T;
};
/** Sends a change that is made the way states are: by copying what changes, and only that. */
const change = <T>(was: T, how: (theirs: T) => T): T => {
  const theirs = structuredClone(was);
  return patchReader()(was, structuredClone(patcher()(theirs, how(theirs)))) as T;
};

describe("patch", () => {
  const state = { a: { x: 1 }, list: [{ n: 1 }, { n: 2 }, { n: 3 }], z: null as unknown };

  it("keeps the very same objects wherever nothing changed", () => {
    const next = change(state, (s) => ({ ...s, z: 5 }));
    expect(next).toEqual({ ...state, z: 5 });
    expect(next.a).toBe(state.a);
    expect(next.list).toBe(state.list);
    expect(change(state, (s) => s)).toBe(state);
  });

  it("follows a list that grows, shrinks, or loses items at the front", () => {
    const grown = change(state, (s) => ({ ...s, list: [...s.list, { n: 4 }] }));
    expect(grown.list.map(({ n }) => n)).toEqual([1, 2, 3, 4]);
    expect(grown.list[2]).toBe(state.list[2]);
    const rolled = change(state, (s) => ({ ...s, list: [...s.list.slice(1), { n: 4 }] }));
    expect(rolled.list.map(({ n }) => n)).toEqual([2, 3, 4]);
    expect(rolled.list[0]).toBe(state.list[1]);
    const swapped = change(state, (s) => ({ ...s, list: [s.list[2], s.list[1], s.list[0]] }));
    expect(swapped.list).toEqual([{ n: 3 }, { n: 2 }, { n: 1 }]);
    expect(swapped.list[2]).toBe(state.list[0]);
    expect(change(state, (s) => ({ ...s, list: [] })).list).toEqual([]);
    expect(change(state, (s) => ({ ...s, list: s.list.slice(0, 1) })).list).toEqual([{ n: 1 }]);
  });

  it("changes an item inside a list, and leaves the ones around it", () => {
    const next = change(state, (s) => ({
      ...s,
      list: s.list.map((item) => (item.n === 2 ? { n: 9 } : item)),
    }));
    expect(next.list).toEqual([{ n: 1 }, { n: 9 }, { n: 3 }]);
    expect(next.list[2]).toBe(state.list[2]);
  });

  it("tells a missing key from an empty one, and keeps the order of the keys", () => {
    type Open = Record<string, unknown>;
    const was: Open = { a: 1, b: 2, c: 3 };
    expect(Object.keys(sent<Open>(was, { c: 3, a: 1 }))).toEqual(["c", "a"]);
    const next = sent<Open>(was, { ...was, d: undefined });
    expect(Object.keys(next)).toEqual(["a", "b", "c", "d"]);
    expect(Object.keys(sent<Open>({ a: undefined }, {}))).toEqual([]);
  });

  it("swaps between kinds of values", () => {
    const pairs: [unknown, unknown][] = [
      [[1], { 0: 1 }],
      [{ 0: 1 }, [1]],
      [null, { a: 1 }],
      [{ a: 1 }, null],
      [0, [0, 1, 2]],
      [
        [1, 2],
        [2, 1, 1],
      ],
      ["a", undefined],
    ];
    for (const [was, now] of pairs) expect(sent(was, now)).toEqual(now);
  });

  it("keeps one object one object when it stands in two places", () => {
    const was = { a: { x: 1, big: [1, 2] }, b: null as unknown };
    const theirs = structuredClone(was);
    const both = { ...theirs.a, x: 2 };
    const patch = patcher()({ a: theirs.a, b: theirs.a }, { a: both, b: both });
    const read = patchReader()({ a: was.a, b: was.a }, structuredClone(patch)) as typeof was;
    expect(read.a).toEqual({ x: 2, big: [1, 2] });
    expect(read.b).toBe(read.a);
    expect(read.a.big).toBe(was.a.big);
  });
});
