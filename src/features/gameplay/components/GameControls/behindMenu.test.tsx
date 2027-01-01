import * as React from "react";

import { HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { GameContext } from "@feat/gameplay/context/index";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { makeContextValue } from "@test/testHelpers";

import { useGameControls } from "./useGameControls";

const play = () => {
  let isOpen = false;
  const game = makeContextValue({ gameOver: false });
  const wrapper: React.FunctionComponent<React.PropsWithChildren> = ({ children }) => (
    <GameContext.Provider value={game}>
      <HeaderPanelOpen.Provider value={isOpen}>{children}</HeaderPanelOpen.Provider>
    </GameContext.Provider>
  );
  const { result, rerender } = renderHook(
    () => useGameControls({ gameStarted: true, playsUnseen: true }),
    { wrapper },
  );
  const setMenu = (open: boolean) => {
    isOpen = open;
    rerender();
  };
  const now = () => [result.current.paused, result.current.behindMenu];
  return { setMenu, now, controls: () => result.current };
};
const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};

afterEach(() => {
  Reflect.deleteProperty(document, "hidden");
  Reflect.deleteProperty(document, "pictureInPictureElement");
  sessionStorage.clear();
  localStorage.clear();
});

it("knows a pause that only the menu made", () => {
  const { setMenu, now } = play();
  expect(now()).toEqual([false, false]);
  setMenu(true);
  expect(now()).toEqual([true, true]);
  setMenu(false);
  expect(now()).toEqual([false, false]);
});

it.each(["setPaused", "setHelpOpen", "setCovered"] as const)(
  "is a full pause behind the menu, too, after %s",
  (pause) => {
    const { setMenu, now, controls } = play();
    act(() => controls()[pause](true));
    setMenu(true);
    expect(now()).toEqual([true, false]);
  },
);

it.each([false, true])("is a full pause once somebody leaves, popped out: %s", (popsOut) => {
  if (popsOut)
    Object.defineProperty(document, "pictureInPictureElement", {
      configurable: true,
      get: () => document.body,
    });
  const { setMenu, now } = play();
  setMenu(true);
  setHidden(true);
  expect(now()).toEqual([true, false]);
  setHidden(false);
  expect(now()).toEqual([true, true]);
});
