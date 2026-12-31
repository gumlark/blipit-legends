import * as React from "react";

import { theme } from "@shared/theme";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, matchRoutes, RouterProvider } from "react-router";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";

vi.mock("@feat/exhibition/pages/ExhibitionSetupPage", () => ({
  default: () => <p>New exhibition setup</p>,
}));

vi.mock(
  "@feat/careerStats/pages/CareerStatsPage",
  () =>
    ({
      default: () => <div data-testid="career-stats-page" />,
    }) satisfies Pick<typeof import("@feat/careerStats/pages/CareerStatsPage"), "default">,
);

const savesPageSuspension = vi.hoisted(() => new Promise<never>(() => {}));

vi.mock("@feat/saves/pages/SavesPage", () => ({
  default: function SuspendedSavesPage(): never {
    throw savesPageSuspension;
  },
}));

// The suspended Saves route must not start a real IndexedDB lookup that outlives this test.
vi.mock("@feat/gameplay/utils/gameToResume", () => ({
  hasGameToResume: vi.fn().mockResolvedValue(false),
}));

vi.mock("@shared/hooks/useSeedDemoTeams", () => ({
  useSeedDemoTeams: vi.fn(),
}));

vi.mock("@shared/hooks/useServiceWorkerUpdate", () => ({
  useServiceWorkerUpdate: () => ({
    updateAvailable: false,
    dismiss: vi.fn(),
    reload: vi.fn(),
  }),
}));

const resetStaleInProgressGames = vi.hoisted(() => vi.fn());
vi.mock("@feat/league/sim/resetStaleGames", () => ({ resetStaleInProgressGames }));
const checkOpenedSeason = vi.hoisted(() => vi.fn());
vi.mock("@feat/league/utils/checkSeason", () => ({ checkOpenedSeason }));
vi.mock("@feat/leagues/pages/SeasonHomePage", () => ({ default: () => <p>Season home</p> }));
vi.mock("@feat/leagues/pages/SeasonSchedulePage", () => ({ default: () => <p>Schedule</p> }));

vi.mock("@storage/db", () => ({
  getDb: vi.fn().mockResolvedValue({}),
  getDbUpgradeError: () => null,
  subscribeToDbUpgradeError: () => () => {},
}));

const { router } = await import("./router");

function renderWithTheme(ui: React.ReactNode) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);
}

/**
 * Smoke test for the app router — verifies the router is created and
 * has the expected top-level route structure.
 *
 * We intentionally keep this test minimal: `createBrowserRouter` is a
 * React Router internal and does not need deep behavioural testing here.
 * Navigation behaviour is covered by the E2E routing spec.
 */
describe("router", () => {
  it("is defined and is an object", () => {
    expect(router).toBeDefined();
    expect(typeof router).toBe("object");
  });

  it("opens the career stats page at /stats from the old /career-stats link", async () => {
    const memory = createMemoryRouter(router.routes, { initialEntries: ["/career-stats"] });
    renderWithTheme(<RouterProvider router={memory} />);
    expect(await screen.findByTestId("career-stats-page")).toBeVisible();
    expect(memory.state.location.pathname).toBe("/stats");
    expect(memory.state.historyAction).toBe("REPLACE");
  });

  it("has routes array", () => {
    // The router object exposes its internal route tree via `routes`
    expect(Array.isArray(router.routes)).toBe(true);
    expect(router.routes.length).toBeGreaterThan(0);
  });

  it.each([
    ["/game", "game"],
    ["/game/", "game"],
    ["/game/league/sg_1", "game/league/:seasonGameId"],
    ["/game/league/sg_1/", "game/league/:seasonGameId"],
    ["/games/missing", "*"],
  ])("keeps the existing route for %s", (address, path) => {
    expect(matchRoutes(router.routes, address)?.at(-1)?.route.path).toBe(path);
  });

  it.each(["/game/league", "/game/league/", "/game/old", "/game/league/sg_1/extra"])(
    "keeps %s open with recovery choices on a direct visit",
    async (address) => {
      const memory = createMemoryRouter(router.routes, { initialEntries: [address] });
      renderWithTheme(<RouterProvider router={memory} />);

      const title = await screen.findByRole("heading", { level: 1, name: "Game not found" });
      await waitFor(() => expect(title).toHaveFocus());
      expect(title).toHaveAccessibleDescription(/device where you started/);
      expect(memory.state.location.pathname).toBe(address);
      expect(screen.getByRole("link", { name: "Go to Leagues" })).toHaveAttribute(
        "href",
        "/leagues",
      );
      expect(screen.getByRole("link", { name: "Open saved games" })).toHaveAttribute(
        "href",
        "/saves",
      );
      expect(screen.getByRole("link", { name: "Start a new game" })).toHaveAttribute(
        "href",
        "/exhibition/new",
      );
    },
  );

  it("returns to the same missing link with Back and restores heading focus", async () => {
    const address = "/game/league/?day=3";
    const memory = createMemoryRouter(router.routes, { initialEntries: [address] });
    renderWithTheme(<RouterProvider router={memory} />);

    fireEvent.click(await screen.findByRole("link", { name: "Start a new game" }));
    expect(await screen.findByText("New exhibition setup")).toBeInTheDocument();
    expect(memory.state.location.pathname).toBe("/exhibition/new");
    await act(async () => {
      await memory.navigate(-1);
    });

    expect(memory.state.location.pathname + memory.state.location.search).toBe(address);
    const title = await screen.findByRole("heading", { name: "Game not found" });
    await waitFor(() => expect(title).toHaveFocus());
  });

  it("provides a visible fallback for lazy page routes", async () => {
    const memoryRouter = createMemoryRouter(router.routes, {
      initialEntries: ["/saves"],
    });

    renderWithTheme(<RouterProvider router={memoryRouter} />);

    await waitFor(() => {
      expect(screen.getByTestId("app-loading-fallback")).toHaveTextContent("Loading page…");
    });
  });

  it.each([
    ["/leagues/s_1", "Season home"],
    ["/leagues/s_1/schedule", "Schedule"],
  ])("frees games stuck in progress when %s is opened directly", async (address, page) => {
    resetStaleInProgressGames.mockClear();
    checkOpenedSeason.mockClear();
    checkOpenedSeason.mockRejectedValueOnce(new Error("db down"));
    resetStaleInProgressGames.mockRejectedValueOnce(new Error("db down"));
    const memoryRouter = createMemoryRouter(router.routes, { initialEntries: [address] });

    renderWithTheme(<RouterProvider router={memoryRouter} />);

    expect(await screen.findByText(page)).toBeInTheDocument();
    expect(resetStaleInProgressGames).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(checkOpenedSeason).toHaveBeenCalledExactlyOnceWith(expect.anything(), "s_1", false),
    );
  });
});
