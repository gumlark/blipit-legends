import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTeamsWithHistory } from "./useTeamsWithHistory";

vi.mock("@feat/customTeams/storage/customTeamStore", () => ({
  CustomTeamStore: { listTeamsWithHistory: vi.fn() },
}));
const listed = vi.mocked(CustomTeamStore.listTeamsWithHistory);
const TEAMS = [{ id: "ct_1" }, { id: "ct_2" }];

beforeEach(() => void listed.mockReset());

describe("useTeamsWithHistory", () => {
  it("knows nothing until the store answers, then who has played", async () => {
    listed.mockResolvedValue(new Set(["ct_2"]));
    const { result } = renderHook(() => useTeamsWithHistory(TEAMS, TEAMS));
    expect(result.current("ct_1")).toBeUndefined();
    await waitFor(() => expect(result.current("ct_1")).toBe(false));
    expect(result.current("ct_2")).toBe(true);
    expect(listed).toHaveBeenCalledExactlyOnceWith(["ct_1", "ct_2"]);
  });

  it("takes every team for one that has played when the store can't answer", async () => {
    listed.mockRejectedValue(new Error("closed"));
    const { result } = renderHook(() => useTeamsWithHistory(TEAMS, TEAMS));
    await waitFor(() => expect(result.current("ct_1")).toBe(true));
  });

  it("asks again when the list is read again, and never without teams", async () => {
    listed.mockResolvedValue(new Set());
    const { rerender } = renderHook(({ teams, list }) => useTeamsWithHistory(teams, list), {
      initialProps: { teams: [] as { id: string }[], list: TEAMS },
    });
    expect(listed).not.toHaveBeenCalled();
    rerender({ teams: TEAMS, list: TEAMS });
    rerender({ teams: TEAMS, list: [...TEAMS] });
    await waitFor(() => expect(listed).toHaveBeenCalledTimes(2));
  });
});
