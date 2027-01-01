import { expect, it, vi } from "vitest";

import { getGameMoment, setGameMoment, subscribeToGameMoment } from "./gameMoment";
import { holdMenuMusic, isMenuMusicHeld, subscribeToMenuMusic } from "./menuMusic";

it("clears the practice moment on pause and detaches the listener on exit", () => {
  const initial = getGameMoment();
  const notify = vi.fn(() => getGameMoment());
  const off = subscribeToGameMoment(notify);
  try {
    setGameMoment("practice");
    setGameMoment(null);
    off();
    setGameMoment("practice");
    expect(notify.mock.results.map(({ value }) => value)).toEqual(["practice", null]);
  } finally {
    off();
    setGameMoment(initial);
  }
});

it("holds menu music for practice and notifies only attached listeners", () => {
  const initial = isMenuMusicHeld();
  const notify = vi.fn(() => isMenuMusicHeld());
  const off = subscribeToMenuMusic(notify);
  try {
    holdMenuMusic(true);
    holdMenuMusic(false);
    off();
    holdMenuMusic(true);
    expect(notify.mock.results.map(({ value }) => value)).toEqual([true, false]);
  } finally {
    off();
    holdMenuMusic(initial);
  }
});
