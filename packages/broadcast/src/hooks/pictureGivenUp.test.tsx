import * as React from "react";

import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
afterEach(() => vi.restoreAllMocks());

/** Like batting practice, which shows a message in place of the picture and stays on the page. */
const Stage: React.FunctionComponent<{ options: object }> = ({ options }) => {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const status = useBroadcastScene({ ...options, canvas } as unknown as Parameters<
    typeof useBroadcastScene
  >[0]);
  return (
    <section>
      {status.phase === "failed" ? <p>No picture</p> : <canvas ref={canvas} />}
      <span>{status.phase}</span>
    </section>
  );
};

it("lets the page go on without its canvas when a phone takes the graphics away", async () => {
  let lose = () => {};
  vi.spyOn(BroadcastScene, "create").mockImplementation(async ({ onContextLost }) => {
    lose = onContextLost;
    const scene = { dispose: vi.fn(), setResolution: vi.fn(), setReducedMotion: vi.fn() };
    return scene as unknown as BroadcastScene;
  });
  const looks = teamLooks(makeState());
  const rest = { looks, identity: "park", timeOfDay: "day", state: () => makeState() };
  const { container, unmount } = render(
    <Stage options={{ ...rest, settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "tv" } }} />,
  );
  await waitFor(() => expect(screen.getByText("ready")).toBeVisible(), { timeout: 20_000 });
  act(() => lose());
  expect(screen.getByText("No picture")).toBeVisible();
  expect(container.querySelector("canvas")).toBeNull();
  unmount();
}, 30_000);
