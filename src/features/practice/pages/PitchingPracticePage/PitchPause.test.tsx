import { PageList, SelectField, SwitchField } from "@blipit/broadcast/components/panel/fields";
import { usePages } from "@blipit/broadcast/components/panel/usePages";
import {
  DEFAULT_BROADCAST_SETTINGS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { defaults, PitchPause } from "./PitchPause";

type Heading = typeof import("@blipit/broadcast/components/panel/PanelHeading").default;

vi.mock("@blipit/broadcast/components/panel/fields", () => ({
  PageList: vi.fn<typeof PageList>(() => <div />),
  SelectField: vi.fn<typeof SelectField>(() => <div />),
  SwitchField: vi.fn<typeof SwitchField>(() => null),
}));
vi.mock("@blipit/broadcast/components/panel/PanelHeading", () => ({
  default: vi.fn<Heading>(() => null),
}));
vi.mock("@blipit/broadcast/components/panel/usePages", () => ({
  usePages: vi.fn<typeof usePages>(),
}));
vi.mock("@blipit/broadcast/components/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@blipit/broadcast/components/settings")>()),
  useBroadcastSettings: vi.fn<typeof useBroadcastSettings>(),
}));
it("starts with free drawing and offers keyboard help, helper switches, the chart and resume", () => {
  vi.mocked(useBroadcastSettings).mockReturnValue([DEFAULT_BROADCAST_SETTINGS, vi.fn()]);
  const menu: ReturnType<typeof usePages> = {
    page: null,
    setPage: vi.fn(),
    reset: vi.fn(),
    backRef: { current: null },
  };
  vi.mocked(usePages).mockReturnValue(menu);
  const original = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const update = vi.fn(),
    resume = vi.fn(),
    chart = vi.fn();
  try {
    const panel = () => (
      <ThemeProvider theme={theme}>
        <PitchPause
          choose={vi.fn()}
          arm="L"
          kind="sinker"
          kinds={["sinker", "slider"]}
          options={defaults}
          update={update}
          leave={vi.fn()}
          resume={resume}
          chart={chart}
          busy={false}
        />
      </ThemeProvider>
    );
    const view = render(panel());
    expect(screen.getByText("Beta · Subject to change")).toBeVisible();
    expect(screen.getByText("Go on")).toHaveFocus();
    vi.mocked(SelectField).mock.calls.at(-1)![0].onChange("tap");
    expect(update).toHaveBeenCalledWith({ tap: true, auto: false });
    vi.mocked(PageList).mock.calls.at(-1)![0].onPage("guide");
    expect(menu.setPage).toHaveBeenCalledWith("guide");
    menu.page = "guide";
    view.rerender(panel());
    expect(screen.getByText("2 · slider")).toBeVisible();
    expect(screen.getByText("Wide bend left")).toBeVisible();
    expect(screen.getByText("Slight bend right")).toBeVisible();
    menu.page = "help";
    view.rerender(panel());
    expect(screen.getByText(/1 sinker.*2 slider/)).toBeVisible();
    const zone = vi.mocked(SwitchField).mock.calls.find(([field]) => field.label === "Strike zone");
    zone![0].onChange(false);
    expect(update).toHaveBeenCalledWith({ zone: false });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(menu.setPage).toHaveBeenLastCalledWith(null);
    menu.page = null;
    view.rerender(panel());
    fireEvent.click(screen.getByText("Drills & chart"));
    expect(chart).toHaveBeenCalledOnce();
    fireEvent.keyDown(screen.getByText("Go on"), { code: "KeyP" });
    expect(resume).toHaveBeenCalledOnce();
    view.unmount();
  } finally {
    HTMLDialogElement.prototype.showModal = original;
    HTMLDialogElement.prototype.close = originalClose;
  }
});
