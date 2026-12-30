import * as React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SwatchesRow } from "./SwatchesRow";

const options = [
  { value: "#4a2c17", label: "Brown", color: "#4a2c17" },
  { value: "#3a6ea5", label: "Blue", color: "#3a6ea5" },
];
const row = (value: string | undefined, onChange = vi.fn()) => (
  <SwatchesRow<string | undefined>
    label="Beard color"
    value={value}
    natural={{ label: "Same as hair", color: "#3a6ea5" }}
    options={options}
    onChange={onChange}
    anyColor
  />
);

it("says which one is chosen: the natural color, a listed one or any other", () => {
  const { rerender } = render(row(undefined));
  expect(screen.getByRole("radio", { name: "Same as hair" })).toBeChecked();
  expect(screen.getByLabelText("Beard color, any color")).toBeInTheDocument();

  // The same color as the hair's, but picked: it stays when the hair changes.
  rerender(row("#3a6ea5"));
  expect(screen.getByRole("radio", { name: "Blue" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Same as hair" })).not.toBeChecked();

  rerender(row("#ffffff"));
  expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  expect(screen.getByLabelText("Beard color, any color, chosen")).toHaveValue("#ffffff");
});

it("hands on what is picked, and nothing for the natural color", () => {
  const onChange = vi.fn();
  render(row("#4a2c17", onChange));
  fireEvent.click(screen.getByRole("radio", { name: "Blue" }));
  fireEvent.change(screen.getByLabelText("Beard color, any color"), {
    target: { value: "#ff0000" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "Same as hair" }));
  expect(onChange.mock.calls).toEqual([["#3a6ea5"], ["#ff0000"], [undefined]]);
});
