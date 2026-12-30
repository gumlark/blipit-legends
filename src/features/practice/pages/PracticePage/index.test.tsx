import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";

import PracticePage from "./index";

it("starts batting, and names the pitching that isn't there yet", () => {
  const router = createMemoryRouter(
    [
      { path: "/practice", element: <PracticePage /> },
      { path: "/practice/batting", element: <p>Batter up</p> },
    ],
    { initialEntries: ["/practice"] },
  );
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("heading", { level: 1, name: "Practice" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("button", { name: "Pitching practice Coming soon" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Start batting" }));
  expect(screen.getByText("Batter up")).toBeVisible();
});
