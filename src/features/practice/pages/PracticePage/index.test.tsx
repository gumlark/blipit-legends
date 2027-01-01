import type PageContainer from "@shared/components/PageLayout/PageContainer";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";

import PracticePage from "./index";

vi.mock("@shared/components/PageLayout/PageContainer", () => ({
  default: vi.fn<typeof PageContainer>(({ children }) => <>{children}</>),
}));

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
  const button = screen.getByRole("button", { name: "Start " + mode });
  if (mode === "pitching") {
    expect(button).toHaveAccessibleDescription("Beta · Subject to change");
    expect(screen.getByText("Beta · Subject to change")).toBeVisible();
  } else {
    expect(button).not.toHaveAccessibleDescription();
  }
  fireEvent.click(button);
  expect(screen.getByText("Ready")).toBeVisible();
});
