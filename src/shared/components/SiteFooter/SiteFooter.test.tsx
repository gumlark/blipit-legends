import * as React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import PageFooter from ".";

const open = (newTab = false) => {
  const router = createMemoryRouter([
    { path: "/", element: <PageFooter newTab={newTab} /> },
    { path: "*", element: <h1>Elsewhere</h1> },
  ]);
  render(<RouterProvider router={router} />);
  return router;
};

afterEach(() => void vi.restoreAllMocks());

it("has the way to report a problem, and leads on inside the app", async () => {
  const router = open();
  expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Report a bug or idea" })).toHaveAttribute(
    "href",
    "https://github.com/gumlark/blipit-legends/issues/new/choose",
  );
  fireEvent.click(screen.getByRole("link", { name: "Contact" }));
  expect(await screen.findByText("Elsewhere")).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/contact");
});

it("goes to the contact page for a report while offline", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const router = open();
  fireEvent.click(screen.getByRole("link", { name: "Report a bug or idea" }));
  expect(router.state.location.pathname).toBe("/contact");
});

it("leaves a game or a form alone: everything opens in a new tab, also offline", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  const router = open(true);
  for (const link of screen.getAllByRole("link")) expect(link).toHaveAttribute("target", "_blank");
  expect(screen.getByRole("link", { name: "Credits (opens in a new tab)" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Report a bug or idea (opens in a new tab)" }));
  expect(opened).toHaveBeenCalledWith("/contact", "_blank", "noopener");
  expect(router.state.location.pathname).toBe("/");
});

it("isn't drawn where there is no app around the page", () => {
  const { container } = render(<PageFooter />);
  expect(container).toBeEmptyDOMElement();
});
