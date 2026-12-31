import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { makeTeam } from "@test/helpers/customTeams";

import { useSavedTeams } from "./useSavedTeams";

vi.mock("@feat/customTeams/storage/customTeamStore", () => ({
  CustomTeamStore: { listCustomTeams: vi.fn() } satisfies Pick<
    typeof CustomTeamStore,
    "listCustomTeams"
  >,
}));

describe("useSavedTeams", () => {
  it("is null until the teams are known, and then has hidden ones too", async () => {
    const teams = [makeTeam({ id: "owls" }), makeTeam({ id: "suns" })];
    vi.mocked(CustomTeamStore.listCustomTeams).mockResolvedValue(teams);
    const { result } = renderHook(() => useSavedTeams());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current?.get("suns")).toBe(teams[1]));
    expect(result.current?.size).toBe(2);
    expect(CustomTeamStore.listCustomTeams).toHaveBeenCalledExactlyOnceWith({
      includeArchived: true,
      withRoster: false,
    });
  });

  it("is empty when the teams can't be read, so that logos are still drawn", async () => {
    vi.mocked(CustomTeamStore.listCustomTeams).mockRejectedValue(new Error("disk"));
    const { result } = renderHook(() => useSavedTeams());
    await waitFor(() => expect(result.current).toEqual(new Map()));
  });
});
