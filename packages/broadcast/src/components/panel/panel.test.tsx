import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { PageList, SelectField, SwitchField } from "./fields";
import PanelHeading from "./PanelHeading";

it("identifies the page row that receives focus on return", () => {
  const choose = vi.fn();
  const pages = [{ name: "guide", title: "Pitch guide", now: "slider" }];
  render(
    <ThemeProvider theme={theme}>
      <PageList pages={pages} onPage={choose} />
    </ThemeProvider>,
  );
  const row = screen.getByRole("button", { name: /Pitch guide/ });
  expect(row).toHaveAttribute("data-page", "guide");
  fireEvent.click(row);
  expect(choose).toHaveBeenCalledWith("guide");
});

it("keeps the Back and Close actions distinct", () => {
  const ref = { current: null };
  const back = vi.fn();
  const close = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <PanelHeading
        title="Pitch guide"
        back={{ label: "Back", onClick: back, ref }}
        close={{ label: "Close", onClick: close }}
      />
    </ThemeProvider>,
  );
  const button = screen.getByRole("button", { name: "Back" });
  expect(ref.current).toBe(button);
  fireEvent.click(button);
  expect(back).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(close).toHaveBeenCalledOnce();
});

it("passes on the selected pitch and the new helper setting", () => {
  const pitch = vi.fn();
  const toggle = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SelectField
        label="Pitch"
        value="slider"
        options={[
          { value: "slider", label: "Slider" },
          { value: "sinker", label: "Sinker" },
        ]}
        onChange={pitch}
      />
      <SwitchField label="Target ring" checked onChange={toggle} />
    </ThemeProvider>,
  );
  const list = screen.getByRole("combobox");
  expect(list).toHaveValue("slider");
  fireEvent.change(list, { target: { value: "sinker" } });
  expect(pitch).toHaveBeenCalledWith("sinker");
  fireEvent.click(screen.getByRole("checkbox", { name: "Target ring" }));
  expect(toggle).toHaveBeenCalledWith(false);
});
