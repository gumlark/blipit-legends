import "fake-indexeddb/auto";

import { PAGE_DEATHS_KEY } from "@blipit/broadcast/hooks/pageDeaths";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "styled-components";
import { afterEach, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import BattingPracticePage from ".";

vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@blipit/broadcast/support", () => ({
  broadcastSupport: () => null,
  canRun3D: () => true,
}));
vi.mock("@blipit/broadcast/components/UniformModel", () => ({ default: () => null }));
vi.mock("../../hooks/usePractice", () => ({
  usePractice: () => ({ loaded: { phase: "loading" } }),
}));

afterEach(() => vi.unstubAllGlobals());

/** One test to a file: a page finds out only once how the last one ended. */
it("has a lighter picture ready after Ultra ended a phone's page", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("coarse"),
    addEventListener() {},
    removeEventListener() {},
  }));
  const saved = () => JSON.parse(localStorage.getItem("broadcastSettings")!);
  localStorage.setItem("broadcastSettings", JSON.stringify({ quality: "ultra", renderScale: 125 }));
  const open = {
    quality: "ultra",
    resolution: 125,
    loaded: 100,
    stage: "playing",
    tab: "a",
    seen: 0,
  };
  localStorage.setItem(PAGE_DEATHS_KEY, JSON.stringify({ open }));
  const teams = [makeTeam({ id: "ct_a", name: "Aces", roster: rosterOf("ct_a") })];
  vi.mocked(useCustomTeams).mockReturnValue({ teams, loading: false, failed: false } as never);
  const page = (
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <BattingPracticePage />
      </MemoryRouter>
    </ThemeProvider>
  );
  const { unmount } = render(page);
  expect(screen.getByText(/its picture is lighter now/)).toBeVisible();
  expect(saved()).toMatchObject({ quality: "auto", renderScale: 100 });
  fireEvent.click(screen.getByTestId("start-practice"));
  // It has been said.
  unmount();
  render(page);
  expect(screen.queryByText(/its picture is lighter now/)).not.toBeInTheDocument();
});
