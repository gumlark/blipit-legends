import * as React from "react";

import { type ContextValue, GameContext } from "@feat/gameplay/context/index";
import { useTellGameMoment } from "@feat/gameplay/hooks/useTellGameMoment";
import { useServiceWorkerUpdate } from "@shared/hooks/useServiceWorkerUpdate";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { expect, it, vi } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import RootLayout from ".";

vi.mock("@shared/hooks/useServiceWorkerUpdate", () => ({
  useServiceWorkerUpdate: vi.fn<typeof useServiceWorkerUpdate>(),
}));
vi.mock("@shared/hooks/useSeedDemoTeams", () => ({
  useSeedDemoTeams: vi.fn<typeof import("@shared/hooks/useSeedDemoTeams").useSeedDemoTeams>(),
}));
vi.mock(
  "@storage/db",
  () =>
    ({
      getDbUpgradeError: () => null,
      subscribeToDbUpgradeError: () => () => undefined,
    }) satisfies Pick<
      typeof import("@storage/db"),
      "getDbUpgradeError" | "subscribeToDbUpgradeError"
    >,
);

const Game = () => {
  useTellGameMoment("playing");
  return null;
};
const page = (state: Partial<ContextValue>) => (
  <MemoryRouter initialEntries={["/game?_sw_update=1"]}>
    <Routes>
      <Route element={<RootLayout />}>
        <Route
          path="/game"
          element={
            <GameContext.Provider value={makeContextValue({ ...state, gameInstanceId: "notice" })}>
              <Game />
            </GameContext.Provider>
          }
        />
      </Route>
    </Routes>
  </MemoryRouter>
);

it("keeps a new version out of play until the next half and clears the notice for a decision", () => {
  vi.mocked(useServiceWorkerUpdate).mockReturnValue({
    isWaiting: true,
    isNoticeOpen: true,
    release: {
      version: "99.0.0",
      sha: "abc1234",
      releases: [{ version: "99.0.0", notes: ["Bats."] }],
    },
    closeNotice: vi.fn(),
    openNotice: vi.fn(),
    updateNow: vi.fn(),
    step: null,
  });
  const banner = () => screen.queryByTestId("update-banner");
  const { rerender } = render(page({ pitchKey: 3, atBat: 0 }));
  expect(banner()).toBeNull();
  rerender(page({ pitchKey: 8, atBat: 0 }));
  expect(banner()).toBeNull();
  rerender(page({ pitchKey: 9, atBat: 1 }));
  expect(banner()).toBeVisible();
  expect(banner()).toHaveTextContent("goes on from the same pitch");
  rerender(page({ pitchKey: 10, atBat: 1, pendingDecision: { kind: "bunt" } }));
  expect(banner()).toBeNull();
  rerender(page({ pitchKey: 10, atBat: 1, pendingDecision: null }));
  expect(banner()).toBeVisible();
});
