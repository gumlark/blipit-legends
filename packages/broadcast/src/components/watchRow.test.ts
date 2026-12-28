import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { announcerChoice, useBroadcastSettings } from "./settings";
import { watchRow } from "./watchRow";

const setUp = () => {
  const onSeated = vi.fn();
  const onEyes = vi.fn();
  const { result } = renderHook(() => useBroadcastSettings());
  const row = () => {
    const [settings, onChange] = result.current;
    return watchRow({ settings, onChange, onSeated, onEyes });
  };
  const saved = () => {
    const [settings] = result.current;
    return [settings.watching, announcerChoice(settings)];
  };
  return { row, saved, onSeated, onEyes, choose: (way: string) => act(() => row().onChange(way)) };
};

describe("TV viewpoints", () => {
  beforeEach(() => localStorage.clear());

  it("offers only picture choices and ignores stale radio actions", () => {
    const { row, saved, choose } = setUp();
    expect(row().value).toBe("tv");
    expect(row().options.map((o) => o.value)).toEqual(["tv", "seat", "eyes"]);
    choose("radio");
    expect(saved()).toEqual(["tv", "television"]);
  });

  it("keeps a viewer's own mute through seats and back to TV", () => {
    localStorage.setItem("broadcastSettings", JSON.stringify({ muted: { booth: true } }));
    const { saved, choose } = setUp();
    choose("seat");
    expect(saved()).toEqual(["seat", "off"]);
    choose("tv");
    expect(saved()).toEqual(["tv", "off"]);
  });

  it("opens the seat picker and returns to the original TV sound", () => {
    const { choose, onSeated, onEyes, saved } = setUp();
    choose("seat");
    expect(onSeated).toHaveBeenCalledOnce();
    expect(saved()).toEqual(["seat", "off"]);
    choose("tv");
    expect(onEyes).not.toHaveBeenCalled();
    expect(saved()).toEqual(["tv", "television"]);
  });

  it("goes on to picking a person, with the sounds of the park alone", () => {
    const { choose, saved, onEyes, onSeated } = setUp();
    choose("eyes");
    expect(onEyes).toHaveBeenCalledOnce();
    expect(onSeated).not.toHaveBeenCalled();
    expect(saved()).toEqual(["eyes", "off"]);
  });
});
