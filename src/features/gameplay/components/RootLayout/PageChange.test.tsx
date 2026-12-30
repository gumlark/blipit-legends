import * as React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import PageChange from "./PageChange";

/** A page whose code is still on its way. */
const Late: React.FunctionComponent = () => {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setReady(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return ready && <h1>Late</h1>;
};

const openSlowly = () => {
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
        { path: "/late", element: <Late /> },
        { path: "/game", element: <h1>Game</h1> },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  return {
    goTo: (path: string) => act(async () => router.navigate(path)),
    wait: () => act(() => void vi.advanceTimersByTime(1000)),
  };
};
const open = () => {
  const { goTo, wait } = openSlowly();
  return async (path: string) => {
    await goTo(path);
    wait();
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

it("waits for the heading of a page that is slow to load", async () => {
  const goTo = open();
  await goTo("/late");
  expect(document.body).toHaveFocus();
  act(() => void vi.advanceTimersByTime(3000));
  act(() => void vi.advanceTimersByTime(400));
  expect(screen.getByRole("heading")).toHaveFocus();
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

it("leaves the focus alone once something on the new page was pressed", async () => {
  const { goTo, wait } = openSlowly();
  await goTo("/teams");
  fireEvent.pointerDown(screen.getByRole("heading"));
  wait();
  expect(document.body).toHaveFocus();
  expect(readOut()).toHaveTextContent("The title");
});
