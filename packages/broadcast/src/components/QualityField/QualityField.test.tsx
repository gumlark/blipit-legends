import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { beforeEach, expect, it, vi } from "vitest";

import { chooseWebGPU, offersWebGPU, useWebGPUTrial } from "../../hooks/webgpuTrial";
import QualityField from ".";

vi.mock("../../hooks/webgpuTrial", () => ({
  chooseWebGPU: vi.fn<typeof chooseWebGPU>(),
  offersWebGPU: vi.fn<typeof offersWebGPU>(),
  useWebGPUTrial: vi.fn<typeof useWebGPUTrial>(),
}));

beforeEach(() => {
  vi.mocked(chooseWebGPU).mockClear();
  vi.mocked(offersWebGPU).mockReturnValue(true);
  vi.mocked(useWebGPUTrial).mockReturnValue(false);
});

function openField() {
  const change = vi.fn<React.ComponentProps<typeof QualityField>["onChange"]>();
  render(
    <ThemeProvider theme={theme}>
      <QualityField
        picture={null}
        settings={{ quality: "auto", renderScale: 100, showFps: false }}
        onChange={change}
      />
    </ThemeProvider>,
  );
  return change;
}

it("accepts picture preferences before Automatic has measured a scene", () => {
  const change = openField();
  const quality = screen.getByRole("combobox", { name: "Graphics quality" });
  expect(quality).toHaveDisplayValue("Automatic");
  expect(screen.getByRole("combobox", { name: "Renderer" })).toHaveDisplayValue("WebGL 2");
  expect(screen.queryByTestId("broadcast-picture-size")).toBeNull();
  fireEvent.change(quality, { target: { value: "low" } });
  expect(change).toHaveBeenCalledWith({ quality: "low" });
  fireEvent.change(screen.getByRole("combobox", { name: "3D resolution" }), {
    target: { value: "75" },
  });
  expect(change).toHaveBeenLastCalledWith({ renderScale: 75 });
});

it("explains the beta and recovery before a player selects WebGPU", () => {
  openField();
  const renderer = screen.getByRole("combobox", { name: "Renderer" });
  expect(renderer).toHaveDisplayValue("WebGL 2");
  expect(screen.getByRole("option", { name: "Try WebGPU (beta)" })).toBeEnabled();
  expect(renderer).toHaveAccessibleDescription(/WebGPU is in beta.*stutter or fail.*WebGL 2/i);
});

it("offers FPS without changing the renderer or drawing size", () => {
  const change = openField();
  const toggle = screen.getByRole("checkbox", { name: "Show FPS" });
  expect(screen.getByText(/longest gap between frames/i)).toBeVisible();
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(change).toHaveBeenCalledWith({ showFps: true });
  expect(chooseWebGPU).not.toHaveBeenCalled();
});

it.each([false, true])("sends only the requested renderer when WebGPU is %s", (enabled) => {
  vi.mocked(useWebGPUTrial).mockReturnValue(enabled);
  const change = openField();
  const picker = screen.getByRole("combobox", { name: "Renderer" });
  expect(picker).toHaveValue(enabled ? "webgpu" : "webgl");
  fireEvent.change(picker, { target: { value: enabled ? "webgl" : "webgpu" } });
  expect(chooseWebGPU).toHaveBeenCalledTimes(1);
  expect(chooseWebGPU).toHaveBeenCalledWith(!enabled);
  expect(change).not.toHaveBeenCalled();
});

it("shows a disabled WebGL choice when WebGPU becomes unavailable", () => {
  vi.mocked(useWebGPUTrial).mockReturnValue(true);
  vi.mocked(offersWebGPU).mockReturnValue(false);
  openField();
  const picker = screen.getByRole("combobox", { name: "Renderer" });
  expect(picker).toBeDisabled();
  expect(picker).toHaveDisplayValue("WebGL 2");
});
