import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { PoppableField } from "./index";

it("keeps the field on the page for the window to copy, but out of reach", () => {
  const onBringBack = vi.fn();
  const field = (away: boolean) => (
    <ThemeProvider theme={theme}>
      <PoppableField away={away} onBringBack={onBringBack}>
        <svg data-testid="field" />
      </PoppableField>
    </ThemeProvider>
  );
  const { rerender } = render(field(false));
  const drawing = screen.getByTestId("field");
  expect(screen.queryByTestId("broadcast-popped-out")).toBeNull();
  rerender(field(true));
  expect(screen.getByTestId("field")).toBe(drawing);
  expect(drawing.parentElement).toHaveAttribute("inert");
  expect(screen.getByRole("status")).toHaveTextContent("Playing in the pop-out window");
  fireEvent.click(screen.getByRole("button", { name: "Bring it back" }));
  expect(onBringBack).toHaveBeenCalledOnce();
  rerender(field(false));
  expect(drawing.parentElement).not.toHaveAttribute("inert");
});
