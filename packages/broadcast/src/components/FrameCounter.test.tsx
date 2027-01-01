import * as React from "react";

import { theme } from "@shared/theme";
import { act, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { FrameCounter } from "./FrameCounter";

it.each(["webgl", "webgpu"] as const)(
  "updates only the %s label and stops on unmount",
  (renderer) => {
    let fps: number | null = null;
    const stop = vi.fn<() => void>();
    const subscribe = vi.fn<React.ComponentProps<typeof FrameCounter>["rate"]["subscribe"]>(
      () => stop,
    );
    const rate = { read: () => fps, subscribe };
    const view = render(
      <ThemeProvider theme={theme}>
        <FrameCounter rate={rate} renderer={renderer} />
      </ThemeProvider>,
    );
    const label = renderer === "webgpu" ? "WebGPU" : "WebGL 2";
    const counter = screen.getByText(label + " · — FPS");
    act(() => {
      fps = 44;
      subscribe.mock.calls[0][0]();
    });
    expect(counter).toHaveTextContent(label + " · 44 FPS");
    view.unmount();
    expect(stop).toHaveBeenCalledOnce();
  },
);
