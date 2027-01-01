import * as React from "react";

import { theme } from "@shared/theme";
import { sendEvent } from "@shared/utils/analytics";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { WebGPUPacing } from "../hooks/webgpuPacing";
import { chooseWebGPU, useWebGPUTrial } from "../hooks/webgpuTrial";
import { WebGPUAdvice } from "./WebGPUAdvice";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));

it.each([false, true])(
  "offers to switch after sustained skips and respects the choice to keep WebGPU (%s)",
  (keep) => {
    const pacing = new WebGPUPacing();
    function Picture() {
      const gpu = useWebGPUTrial();
      return (
        <>
          <span>{gpu ? "GPU" : "GL"}</span>
          <WebGPUAdvice pacing={pacing} stage={{ current: null }} />
        </>
      );
    }
    vi.mocked(sendEvent).mockClear();
    chooseWebGPU(true);
    expect(sendEvent).toHaveBeenCalledWith("broadcast_renderer", {
      action: "selected",
      renderer: "webgpu",
    });
    const view = render(
      <ThemeProvider theme={theme}>
        <Picture />
      </ThemeProvider>,
    );
    try {
      const notice = screen.getByRole("status");
      expect(notice).toBeEmptyDOMElement();
      expect(screen.queryByTestId("webgpu-advice")).toBeNull();
      act(() => {
        for (let t = 0; t <= 10000; t += 50) pacing.sample(t, true);
      });
      expect(screen.getByRole("status")).toBe(notice);
      expect(notice).toHaveTextContent("skipping");
      expect(notice).toHaveTextContent("Switch to WebGL 2");
      expect(screen.getByText("GPU")).toBeVisible();
      fireEvent.click(
        screen.getByRole("button", { name: keep ? "Keep WebGPU" : "Switch to WebGL 2" }),
      );
      expect(sendEvent).toHaveBeenCalledTimes(keep ? 1 : 2);
      if (!keep)
        expect(sendEvent).toHaveBeenLastCalledWith("broadcast_renderer", {
          action: "selected",
          renderer: "webgl",
        });
      expect(screen.getByText(keep ? "GPU" : "GL")).toBeVisible();
      act(() => {
        for (let t = 10100; t < 25000; t += 100) pacing.sample(t, true);
      });
      expect(screen.getByRole("status")).toBe(notice);
      expect(notice).toBeEmptyDOMElement();
      expect(screen.queryByTestId("webgpu-advice")).toBeNull();
    } finally {
      view.unmount();
      chooseWebGPU(false);
    }
  },
);
