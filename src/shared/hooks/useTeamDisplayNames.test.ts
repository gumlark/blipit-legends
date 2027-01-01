import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { teamsCollection } from "@storage/db";

import { useTeamDisplayNames } from "./useTeamDisplayNames";

vi.mock(import("@storage/db"), () => ({ teamsCollection: vi.fn() }));

const TEAMS: Record<string, { name: string; city?: string }> = {
  owls: { name: "Owls", city: "Reno" },
  suns: { name: "Suns" },
};
const findByIds = vi.fn((ids: string[]) => ({
  exec: async () =>
    new Map(ids.filter((id) => TEAMS[id]).map((id) => [id, { toJSON: () => TEAMS[id] }])),
}));

describe("useTeamDisplayNames", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(teamsCollection).mockResolvedValue({ findByIds } as never);
  });

  it("names every team, with its city when it has one, and those that are gone", async () => {
    const { result } = renderHook(() => useTeamDisplayNames(["owls", "suns", "gone"]));
    expect(result.current.size).toBe(0);
    await waitFor(() =>
      expect(Object.fromEntries(result.current)).toEqual({
        owls: "Reno Owls",
        suns: "Suns",
        gone: "Unknown Team",
      }),
    );
  });

  it("looks each team up once, and again only for other teams", async () => {
    const { result, rerender } = renderHook(({ ids }) => useTeamDisplayNames(ids), {
      initialProps: { ids: ["suns", "owls", "suns"] },
    });
    await waitFor(() => expect(result.current.size).toBe(2));
    const names = result.current;
    rerender({ ids: ["owls", "suns"] });
    expect(result.current).toBe(names);
    expect(findByIds.mock.calls).toEqual([[["owls", "suns"]]]);
    rerender({ ids: ["owls"] });
    await waitFor(() => expect(result.current.size).toBe(1));
  });

  it("calls every team unknown when they can't be read", async () => {
    vi.mocked(teamsCollection).mockRejectedValue(new Error("disk"));
    const { result } = renderHook(() => useTeamDisplayNames(["owls"]));
    await waitFor(() => expect(result.current.get("owls")).toBe("Unknown Team"));
  });

  it("asks for nothing without teams", () => {
    renderHook(() => useTeamDisplayNames([]));
    expect(teamsCollection).not.toHaveBeenCalled();
  });
});
