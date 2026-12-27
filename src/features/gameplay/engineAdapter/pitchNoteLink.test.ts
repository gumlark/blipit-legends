import { afterEach, describe, expect, it, vi } from "vitest";

import { followPitchNoteLink, showsPitchNotes } from "./pitchNoteLink";

const blocked = () => {
  throw new Error("blocked");
};

describe("the link that shows the last pitch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
  });
  const open = (address: string) => {
    window.history.replaceState({ idx: 0 }, "", address);
    followPitchNoteLink();
    return window.location.pathname + window.location.search + window.location.hash;
  };

  it("shows the card, also without the link later, until the other link", () => {
    expect(showsPitchNotes()).toBe(false);
    expect(open("/exhibition/new?pitchNotes=on&a=1#b")).toBe("/exhibition/new?a=1#b");
    expect(window.history.state).toEqual({ idx: 0 });
    open("/");
    expect(showsPitchNotes()).toBe(true);
    expect(open("/?pitchNotes=off")).toBe("/");
    expect(showsPitchNotes()).toBe(false);
  });

  it("preserves an existing opt-in and accepts bookmarked links without changing the game", () => {
    localStorage.setItem("_newEngineTrial", "1");
    expect(showsPitchNotes()).toBe(true);
    expect(open("/?engine=today")).toBe("/");
    expect(showsPitchNotes()).toBe(false);
    expect(open("/?engine=new")).toBe("/");
    expect(showsPitchNotes()).toBe(true);
    expect(open("/?pitchNotes=off&engine=new#page")).toBe("/#page");
    expect(showsPitchNotes()).toBe(false);
  });
  it.each(["/", "/?pitchNotes=other", "/?engine=", "/?engine=fast"])(
    "does nothing for %s",
    (address) => {
      expect(open(address)).toBe(address);
      expect(showsPitchNotes()).toBe(false);
    },
  );

  it("shows no card where the browser keeps nothing", () => {
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(open("/?pitchNotes=on")).toBe("/");
    expect(showsPitchNotes()).toBe(false);
  });
});
