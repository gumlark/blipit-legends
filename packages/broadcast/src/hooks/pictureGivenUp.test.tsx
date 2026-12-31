import * as React from "react";

import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { DEFAULT_BROADCAST_SETTINGS } from "../components/settings";
import type { BroadcastScene as Scene } from "../renderer/scene/BroadcastScene";
import { teamLooks } from "../renderer/scene/teamLooks";
import { BroadcastScene } from "../renderer/stadium";
import { useBroadcastScene } from "./useBroadcastScene";

vi.mock("../renderer/stadium", () => {
  const picture = { create: vi.fn() };
  const parts = { createBallpark: vi.fn(), loadCharacterLibrary: vi.fn() };
  return { BroadcastScene: picture, ...parts } satisfies Record<
    keyof typeof import("../renderer/stadium"),
    unknown
  >;
});
vi.mock("../offline/fetchCode", () => ({ fetchCode: async () => {} }));
afterEach(() => void vi.mocked(BroadcastScene.create).mockReset());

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
  vi.mocked(BroadcastScene.create).mockImplementation(async ({ onContextLost }) => {
    lose = onContextLost;
    const scene = { dispose: vi.fn(), setResolution: vi.fn(), setReducedMotion: vi.fn() };
    return scene as unknown as Scene;
  });
  const looks = teamLooks(makeState());
  const rest = { looks, identity: "park", timeOfDay: "day", state: () => makeState() };
  const options = { ...rest, settings: { ...DEFAULT_BROADCAST_SETTINGS, watching: "tv" } };
  const { container, unmount } = render(<Stage options={options} />);
  await waitFor(() => expect(screen.getByText("ready")).toBeVisible());
  act(() => lose());
  expect(screen.getByText("No picture")).toBeVisible();
  expect(container.querySelector("canvas")).toBeNull();
  unmount();
});

it("starts again only when it is asked to", async () => {
  const lost: (() => void)[] = [];
  const dispose = vi.fn();
  vi.mocked(BroadcastScene.create).mockImplementation(async ({ onContextLost }) => {
    lost.push(onContextLost);
    return {
      ...{ dispose, setResolution: vi.fn(), setReducedMotion: vi.fn() },
    } as unknown as Scene;
  });
  const canvas = { current: document.body.appendChild(document.createElement("canvas")) };
  const at = (attempt: number) =>
    ({
      ...{ canvas, attempt, identity: "park", timeOfDay: "day", looks: teamLooks(makeState()) },
      ...{ state: () => makeState(), settings: DEFAULT_BROADCAST_SETTINGS },
    }) as unknown as Parameters<typeof useBroadcastScene>[0];
  const { result, rerender, unmount } = renderHook(useBroadcastScene, { initialProps: at(0) });
  const isReady = () => waitFor(() => expect(result.current.phase).toBe("ready"));
  await isReady();
  act(() => lost[0]!());
  rerender(at(0));
  expect(result.current.phase).toBe("failed");
  expect(canvas.current.isConnected).toBe(true);
  rerender(at(1));
  await isReady();
  expect(lost).toHaveLength(2);
  expect(dispose).toHaveBeenCalledOnce();
  unmount();
  expect(canvas.current.isConnected).toBe(true);
});
