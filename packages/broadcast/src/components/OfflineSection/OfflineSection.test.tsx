import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { offlineState, saveOffline } from "../../offline/offlineCopy";
import OfflineSection from "./index";

vi.mock("../../offline/offlineCopy", () => ({
  offlineState: vi.fn(),
  watchOffline: () => () => {},
  checkOffline: vi.fn(),
  saveOffline: vi.fn(),
}));

it("distinguishes a full device from a connection failure and allows an offline retry", () => {
  const section = () => (
    <ThemeProvider theme={theme}>
      <OfflineSection />
    </ThemeProvider>
  );
  const state = vi.mocked(offlineState);
  state.mockReturnValue({ status: "available", bytes: 2500000 });
  const { rerender } = render(section());
  fireEvent.click(screen.getByRole("button", { name: "Download 3D for offline (3 MB)" }));
  expect(saveOffline).toHaveBeenCalledOnce();
  state.mockReturnValue({ status: "saving", loaded: 450, bytes: 2500000 });
  rerender(section());
  expect(screen.getByRole("progressbar", { name: "3D download" }).getAttribute("value")).toBe(
    "450",
  );
  state.mockReturnValue({ status: "failed", noSpace: true, bytes: 2500000 });
  rerender(section());
  expect(screen.getByRole("alert").textContent).toContain("enough free space");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(saveOffline).toHaveBeenCalledTimes(2);
  state.mockReturnValue({ status: "failed", bytes: 2500000 });
  rerender(section());
  expect(screen.getByRole("alert").textContent).toContain("connection");
  state.mockReturnValue({ status: "saved", bytes: 2500000 });
  rerender(section());
  expect(screen.getByText(/works offline/)).toBeTruthy();
});
