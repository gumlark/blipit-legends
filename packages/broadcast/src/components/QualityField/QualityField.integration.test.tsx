import * as React from "react";

import { theme } from "@shared/theme";
import { sendEvent } from "@shared/utils/analytics";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import QualityField from ".";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));

it("follows renderer changes without changing picture quality", () => {
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn<() => Promise<null>>() } });
  const change = vi.fn<React.ComponentProps<typeof QualityField>["onChange"]>();
  try {
    render(
      <ThemeProvider theme={theme}>
        <QualityField
          picture={null}
          settings={{ quality: "low", renderScale: 100 }}
          onChange={change}
        />
      </ThemeProvider>,
    );
    const picker = screen.getByRole("combobox", { name: "Renderer" });
    expect(picker).toHaveDisplayValue("WebGL 2");
    fireEvent.change(picker, { target: { value: "webgpu" } });
    expect(picker).toHaveDisplayValue("Try WebGPU");
    fireEvent.change(picker, { target: { value: "webgl" } });
    expect(picker).toHaveDisplayValue("WebGL 2");
    expect(change).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
