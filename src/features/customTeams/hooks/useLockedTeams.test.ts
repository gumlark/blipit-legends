import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useLockedTeams } from "./useLockedTeams";

vi.mock("@feat/customTeams/storage/customTeamStore", () => ({
  CustomTeamStore: { listLockedTeamIds: vi.fn() },
}));
const list = vi.mocked(CustomTeamStore.listLockedTeamIds);
const TEAMS = [{ id: "ct_1" }];

beforeEach(() => void list.mockReset());

describe("useLockedTeams", () => {
  it("is null until the store answers, then holds the teams in a season", async () => {
    list.mockResolvedValue(new Set(["ct_1"]));
    const { result } = renderHook(() => useLockedTeams(TEAMS));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual(new Set(["ct_1"])));
  });

  it("locks nothing when the store can't answer", async () => {
    list.mockRejectedValue(new Error("closed"));
    const { result } = renderHook(() => useLockedTeams(TEAMS));
    await waitFor(() => expect(result.current).toEqual(new Set()));
  });

  it("asks again for another list, and never for an empty one", async () => {
    list.mockResolvedValue(new Set());
    const { rerender } = renderHook(({ teams }) => useLockedTeams(teams), {
      initialProps: { teams: [] as { id: string }[] },
    });
    expect(list).not.toHaveBeenCalled();
    rerender({ teams: TEAMS });
    rerender({ teams: TEAMS });
    expect(list).toHaveBeenCalledTimes(1);
    rerender({ teams: [...TEAMS] });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });
});
