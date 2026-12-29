import * as React from "react";

import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import PageChange from "./PageChange";

const open = () => {
  const router = createMemoryRouter([
    {
      element: (
        <>
          <button>Menu</button>
          <Outlet />
          <PageChange />
        </>
      ),
      children: [
        { path: "/", element: <button>Play</button> },
        { path: "/teams", element: <h1>Teams</h1> },
        { path: "/game", element: <h1>Game</h1> },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  return async (path: string) => {
    await act(async () => router.navigate(path));
    act(() => void vi.advanceTimersByTime(1000));
  };
};

const readOut = () => document.querySelector("[aria-live]");

beforeEach(() => {
  vi.useFakeTimers();
  document.title = "The title";
});
afterEach(() => void vi.useRealTimers());

it("says nothing about the first page", () => {
  open();
  act(() => void vi.advanceTimersByTime(1000));
  expect(readOut()).toBeEmptyDOMElement();
});

it("moves lost focus to the heading of the new page", async () => {
  const goTo = open();
  screen.getByRole("button", { name: "Play" }).focus();
  await goTo("/teams");
  expect(screen.getByRole("heading")).toHaveFocus();
  expect(readOut()).toBeEmptyDOMElement();
});

it("reads the title out when the focus is still somewhere", async () => {
  const goTo = open();
  screen.getByRole("button", { name: "Menu" }).focus();
  await goTo("/teams");
  expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
  expect(readOut()).toHaveTextContent("The title");
});

it("leaves the focus free in a game, for the manager's questions", async () => {
  const goTo = open();
  await goTo("/game");
  expect(document.body).toHaveFocus();
  expect(readOut()).toHaveTextContent("The title");
});
