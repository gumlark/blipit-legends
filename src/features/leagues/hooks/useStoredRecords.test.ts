import { act, renderHook } from "@testing-library/react";
import { useRxCollection } from "rxdb/plugins/react";
import { Subject } from "rxjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useStoredRecords } from "./useStoredRecords";

vi.mock(import("rxdb/plugins/react"), () => ({ useRxCollection: vi.fn() }));

type Doc = { toJSON: () => { id: string } };
const docs = (...ids: string[]): Doc[] => ids.map((id) => ({ toJSON: () => ({ id }) }));

const ALL = { selector: {} };
const ACTIVE = { selector: { status: "active" } };
/** What the collection answers, by query. */
let answers: Map<object, Subject<Doc[]>>;
const find = vi.fn((query: object) => ({ $: answers.get(query)! }));

const NOTHING_YET = { records: [], error: null, loading: true };

describe("useStoredRecords", () => {
  beforeEach(() => {
    answers = new Map([ALL, ACTIVE].map((query) => [query, new Subject<Doc[]>()]));
    vi.mocked(useRxCollection).mockReturnValue({ find } as never);
  });

  const open = () =>
    renderHook(({ query }) => useStoredRecords<{ id: string }>("seasons", query), {
      initialProps: { query: ALL as object },
    });

  it("loads until the first answer, also when that is empty, and then follows changes", () => {
    const { result } = open();
    expect(useRxCollection).toHaveBeenCalledWith("seasons");
    expect(result.current).toEqual(NOTHING_YET);
    act(() => answers.get(ALL)!.next([]));
    expect(result.current).toEqual({ records: [], error: null, loading: false });
    act(() => answers.get(ALL)!.next(docs("a", "b")));
    expect(result.current.records).toEqual([{ id: "a" }, { id: "b" }]);
  });

  it("says that the records can't be read, and shows none", () => {
    const { result } = open();
    act(() => answers.get(ALL)!.next(docs("a")));
    act(() => answers.get(ALL)!.error(new Error("disk")));
    expect(result.current).toEqual({ records: [], error: "disk", loading: false });
  });

  it("doesn't take the answer to an earlier query for one to the new query", () => {
    const { result, rerender } = open();
    act(() => answers.get(ALL)!.next(docs("a", "b")));
    rerender({ query: ACTIVE });
    expect(result.current).toEqual(NOTHING_YET);
    expect(answers.get(ALL)!.observed).toBe(false);
    act(() => answers.get(ACTIVE)!.next(docs("b")));
    expect(result.current).toEqual({ records: [{ id: "b" }], error: null, loading: false });
  });

  it("goes on loading while there is no collection", () => {
    vi.mocked(useRxCollection).mockReturnValue(null as never);
    expect(open().result.current).toEqual(NOTHING_YET);
  });
});
