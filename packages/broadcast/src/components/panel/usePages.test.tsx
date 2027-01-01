import { act, render, renderHook, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { usePages } from "./usePages";

it("opens at the top, restores the chosen row and resets without taking focus", () => {
  const { container } = render(
    <>
      <button data-page="guide">Guide</button>
      <button data-page="help">Help</button>
      <button>Back</button>
      <button>Resume</button>
    </>,
  );
  const panel = { current: container };
  const { result } = renderHook(() => usePages<"guide" | "help">(panel));
  const back = screen.getByText<HTMLButtonElement>("Back");
  result.current.backRef.current = back;
  expect(result.current.page).toBeNull();
  container.scrollTop = 60;
  act(() => result.current.setPage("help"));
  expect(result.current.page).toBe("help");
  expect(container.scrollTop).toBe(0);
  expect(back).toHaveFocus();
  act(() => result.current.setPage(null));
  expect(result.current.page).toBeNull();
  expect(screen.getByText("Help")).toHaveFocus();

  act(() => result.current.setPage("guide"));
  const resume = screen.getByText("Resume");
  resume.focus();
  act(() => result.current.reset());
  expect(result.current.page).toBeNull();
  expect(resume).toHaveFocus();
});
