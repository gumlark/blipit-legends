import * as React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { openVisit, visitFailed } from "../../analytics/visit";
import { fetchCode } from "../../offline/fetchCode";
import { BROADCAST_SETTINGS_KEY, DEFAULT_BROADCAST_SETTINGS } from "../settings";
import BroadcastGate from ".";
import { loadStage } from "./loadStage";

vi.mock("../../offline/fetchCode", () => ({ fetchCode: vi.fn(async () => {}) }));
vi.mock("../../analytics/visit", () => ({ openVisit: vi.fn(), visitFailed: vi.fn() }));
vi.mock("./loadStage", () => ({ loadStage: vi.fn() }));
vi.mock("./useSavedLooks", () => ({ useSavedLooks: () => ({}) }));

beforeEach(() => {
  vi.mocked(loadStage).mockReset();
  vi.mocked(loadStage).mockRejectedValue(
    new TypeError("Failed to fetch dynamically imported module"),
  );
});
afterEach(() => {
  localStorage.removeItem(BROADCAST_SETTINGS_KEY);
  vi.mocked(openVisit).mockReset();
  vi.mocked(visitFailed).mockClear();
  vi.restoreAllMocks();
});

it("starts and ends TV visits without counting time spent on the Radio field", () => {
  const close = vi.fn();
  vi.mocked(openVisit).mockReturnValue(close);
  const props = {
    onUnavailable: vi.fn(),
    teams: ["away", "home"],
  } as unknown as React.ComponentProps<typeof BroadcastGate>;
  const { rerender, unmount } = render(<BroadcastGate {...props} showField />);
  expect(openVisit).not.toHaveBeenCalled();
  rerender(<BroadcastGate {...props} showField={false} />);
  expect(openVisit).toHaveBeenCalledTimes(1);
  rerender(<BroadcastGate {...props} showField />);
  expect(close).toHaveBeenCalledTimes(1);
  rerender(<BroadcastGate {...props} showField={false} />);
  expect(openVisit).toHaveBeenCalledTimes(2);
  unmount();
  expect(close).toHaveBeenCalledTimes(2);
});

it.each([true, false])(
  "opens bundled Radio without requesting the optional picture (field %s)",
  async (showField) => {
    if (!showField)
      localStorage.setItem(
        BROADCAST_SETTINGS_KEY,
        JSON.stringify({ ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" }),
      );
    vi.mocked(fetchCode).mockClear();
    const onUnavailable = vi.fn();
    const props = { onUnavailable, teams: ["away", "home"] } as unknown as React.ComponentProps<
      typeof BroadcastGate
    >;
    render(<BroadcastGate {...props} showField={showField} />);
    // The shared stage is needed for Radio too, so it needs its own recovery.
    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(fetchCode).not.toHaveBeenCalled();
  },
);

it.each([true, false])(
  "retries a failed shared stage without switching views (field %s)",
  async (showField) => {
    vi.mocked(loadStage)
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockResolvedValueOnce({ default: () => <div>Game display ready</div> } as never);
    const onUnavailable = vi.fn();
    const props = { onUnavailable, teams: ["away", "home"] } as unknown as React.ComponentProps<
      typeof BroadcastGate
    >;
    render(<BroadcastGate {...props} showField={showField} />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByRole("alert")).toHaveTextContent(/reload/i);
    expect(visitFailed).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    expect(await screen.findByText("Game display ready")).toBeVisible();
    expect(loadStage).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onUnavailable).not.toHaveBeenCalled();
  },
);

it("does not import code that could not be fetched, which some browsers would remember", async () => {
  vi.mocked(fetchCode).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const onUnavailable = vi.fn();
  const props = { onUnavailable, teams: ["away", "home"] } as unknown as React.ComponentProps<
    typeof BroadcastGate
  >;
  render(<BroadcastGate {...props} />);
  await waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
  expect(loadStage).not.toHaveBeenCalled();
});

it("does not import the stage after a pending download is abandoned", async () => {
  let finish!: () => void;
  vi.mocked(fetchCode).mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
  const props = {
    onUnavailable: vi.fn(),
    teams: ["away", "home"],
  } as unknown as React.ComponentProps<typeof BroadcastGate>;
  const { unmount } = render(<BroadcastGate {...props} />);
  unmount();
  await act(async () => finish());
  expect(loadStage).not.toHaveBeenCalled();
});

it("reports a 3D view that was never downloaded instead of breaking the game", async () => {
  vi.mocked(fetchCode).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const onUnavailable = vi.fn();
  const props = { onUnavailable, teams: ["away", "home"] } as unknown as React.ComponentProps<
    typeof BroadcastGate
  >;
  const { container } = render(<BroadcastGate {...props} />);
  await waitFor(() =>
    expect(onUnavailable).toHaveBeenCalledWith(expect.stringMatching(/offline/), false),
  );
  expect(container).toBeEmptyDOMElement();
});

it("holds the place of the picture while its code downloads, and again on a retry", async () => {
  let finish!: () => void;
  vi.mocked(fetchCode).mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
  let arrive!: (module: never) => void;
  vi.mocked(loadStage)
    .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
    .mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  const props = {
    onUnavailable: vi.fn(),
    teams: ["away", "home"],
  } as unknown as React.ComponentProps<typeof BroadcastGate>;
  render(<BroadcastGate {...props} />);
  expect(screen.getByRole("status")).toHaveTextContent("Getting the broadcast ready…");
  await act(async () => finish());
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(screen.getByRole("status")).toHaveTextContent("Getting the broadcast ready…");
  await act(async () => arrive({ default: () => <div>Game display ready</div> } as never));
  expect(screen.getByText("Game display ready")).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("shows no picture on its way when Radio opens", async () => {
  vi.mocked(loadStage).mockReturnValueOnce(new Promise(() => {}));
  const props = {
    onUnavailable: vi.fn(),
    teams: ["away", "home"],
    showField: true,
  } as unknown as React.ComponentProps<typeof BroadcastGate>;
  const { container } = render(<BroadcastGate {...props} />);
  expect(container).toBeEmptyDOMElement();
});
