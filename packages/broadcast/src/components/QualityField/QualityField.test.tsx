import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import QualityField from ".";

it("accepts picture preferences before Automatic has measured a scene", () => {
  const change = vi.fn<React.ComponentProps<typeof QualityField>["onChange"]>();
  render(
    <ThemeProvider theme={theme}>
      <QualityField
        picture={null}
        settings={{ quality: "auto", renderScale: 100 }}
        onChange={change}
      />
    </ThemeProvider>,
  );
  const quality = screen.getByRole("combobox", { name: "Graphics quality" });
  expect(quality).toHaveDisplayValue("Automatic");
  expect(screen.queryByTestId("broadcast-picture-size")).toBeNull();
  fireEvent.change(quality, { target: { value: "low" } });
  expect(change).toHaveBeenCalledWith({ quality: "low" });
  fireEvent.change(screen.getByRole("combobox", { name: "3D resolution" }), {
    target: { value: "75" },
  });
  expect(change).toHaveBeenLastCalledWith({ renderScale: 75 });
});
