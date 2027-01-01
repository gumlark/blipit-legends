import * as React from "react";

import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { chooseWebGPU } from "../hooks/webgpuTrial";
import { WebGPUAdvice } from "./WebGPUAdvice";

vi.mock("../hooks/webgpuTrial", () => ({ chooseWebGPU: vi.fn<typeof chooseWebGPU>() }));

it.each(["Keep WebGPU", "Switch to WebGL 2"])(
  "returns keyboard focus to play after %s",
  async (choice) => {
    vi.mocked(chooseWebGPU).mockClear();
    const stage = React.createRef<HTMLElement>();
    const pacing = {
      shouldWarn: () => true,
      subscribe: () => () => {},
      dismiss: vi.fn(),
    } satisfies React.ComponentProps<typeof WebGPUAdvice>["pacing"];
    render(
      <ThemeProvider theme={theme}>
        <section tabIndex={-1} ref={stage}>
          <WebGPUAdvice stage={stage} pacing={pacing} />
        </section>
      </ThemeProvider>,
    );
    const user = userEvent.setup();
    screen.getByRole("button", { name: choice }).focus();
    await user.keyboard("{Enter}");
    expect(stage.current).toHaveFocus();
    expect(pacing.dismiss).toHaveBeenCalledOnce();
    if (choice === "Keep WebGPU") expect(chooseWebGPU).not.toHaveBeenCalled();
    else expect(chooseWebGPU).toHaveBeenCalledWith(false);
  },
);
