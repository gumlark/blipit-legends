import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it } from "vitest";

import PracticePage from "./index";

it.each(["batting", "pitching"])("starts %s", (mode) => {
  const router = createMemoryRouter(
    [
      { path: "/practice", element: <PracticePage /> },
      { path: "/practice/" + mode, element: <p>Ready</p> },
    ],
    { initialEntries: ["/practice"] },
  );
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("heading", { level: 1, name: "Practice" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Home" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Start " + mode }));
  expect(screen.getByText("Ready")).toBeVisible();
});
