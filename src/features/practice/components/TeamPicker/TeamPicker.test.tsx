import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { makeTeam } from "@test/helpers/customTeams";

import TeamPicker from ".";

it("shows the selected club and passes the chosen team's ID", () => {
  const one = makeTeam({ id: "ct_a", name: "Owls", city: "Portland" });
  const two = makeTeam({ id: "ct_b", name: "Hawks" });
  const choose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <TeamPicker teams={[one, two]} team={two} onTeam={choose} />
    </ThemeProvider>,
  );
  const picker = screen.getByRole("combobox", { name: "Team" });
  expect(picker).toHaveValue(two.id);
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Portland Owls",
    "Hawks",
  ]);
  fireEvent.change(picker, { target: { value: one.id } });
  expect(choose).toHaveBeenCalledWith(one.id);
});
