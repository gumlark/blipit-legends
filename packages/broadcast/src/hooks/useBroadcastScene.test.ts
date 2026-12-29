import type { TimeOfDay } from "@blipit/scene3d/renderer/types";
import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("@feat/gameplay/context/gamePlace", () => ({ useGamePlace: () => ({ attendance }) }));
const attendance = { seed: 4, share: 0.75 };
vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));

it("builds the park for the time of day the game is played at, not the one in the settings", async () => {
  const setResolution = vi.fn();
  const display = new EventTarget() as MediaQueryList;
  const media = vi.spyOn(window, "matchMedia").mockReturnValue(display);
  const create = vi.spyOn(BroadcastScene, "create").mockImplementation(
    async () =>
      ({
        dispose: vi.fn(),
        setResolution,
        setReducedMotion: vi.fn(),
      }) as unknown as BroadcastScene,
  );
  const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
  const settings = { quality: "low", timeOfDay: "day", renderScale: 75 };
  const at = (timeOfDay: TimeOfDay) =>
    ({
      ...{ canvas, settings, timeOfDay },
      looks: teamLooks(makeState()),
      identity: "park",
      state: () => makeState(),
    }) as unknown as Parameters<typeof useBroadcastScene>[0];
  const { result, rerender, unmount } = renderHook(useBroadcastScene, {
    initialProps: at("night"),
  });
  const built = () => create.mock.calls.map(([{ timeOfDay }]) => timeOfDay);
  // All of the 3D code is imported for real, which a busy machine takes a while over.
  await waitFor(() => expect(result.current.phase).toBe("ready"), { timeout: 20_000 });
  expect(built()).toEqual(["night"]);
  expect(create.mock.calls[0][0].attendance).toEqual(attendance);
  expect(create.mock.calls[0][0].renderScale).toBe(75);
  const night = at("night");
  rerender({ ...night, settings: { ...night.settings, renderScale: 50 } });
  expect(setResolution).toHaveBeenLastCalledWith(50);
  setResolution.mockClear();
  display.dispatchEvent(new Event("change"));
  expect(setResolution).toHaveBeenCalledExactlyOnceWith(50);
  expect(built()).toEqual(["night"]);
  // The next game in the same park is played at another time.
  rerender(at("sunset"));
  await waitFor(() => expect(built()).toEqual(["night", "sunset"]), { timeout: 20_000 });
  unmount();
  setResolution.mockClear();
  display.dispatchEvent(new Event("change"));
  expect(setResolution).not.toHaveBeenCalled();
  media.mockRestore();
}, 300_000);
