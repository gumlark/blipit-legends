import { sendEvent } from "@shared/utils/analytics";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

/** The browser makes its offer once per page, so each test gets its own copy of the module. */
const open = async () => {
  vi.resetModules();
  (await import("@shared/utils/install")).watchForInstall();
  const { default: InstallButton } = await import("./index");
  render(<InstallButton />);
};
const button = () => screen.queryByRole("button", { name: "Install BlipIt" });
const offer = (prompt: () => Promise<unknown>) => {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  act(() => void window.dispatchEvent(event));
  return event;
};
const runsInstalled = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

beforeEach(() => runsInstalled(false));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(sendEvent).mockClear();
});

it("opens the browser's own window once, and goes away when the app is installed", async () => {
  await open();
  let close = () => {};
  const prompt = vi.fn(() => new Promise<void>((done) => (close = done)));
  expect(offer(prompt).defaultPrevented).toBe(true);
  fireEvent.click(button()!);
  fireEvent.click(button()!);
  expect(prompt).toHaveBeenCalledOnce();
  expect(sendEvent).toHaveBeenCalledExactlyOnceWith("install_pressed", { way: "prompt" });
  await act(async () => close());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  act(() => void window.dispatchEvent(new Event("appinstalled")));
  expect(button()).not.toBeInTheDocument();
});

it("says that the app is already installed where the browser knows it", async () => {
  vi.stubGlobal("navigator", {
    ...navigator,
    userAgent: "Android",
    getInstalledRelatedApps: () => Promise.resolve([{ platform: "webapp" }]),
  });
  await open();
  await act(async () => void fireEvent.click(button()!));
  expect(screen.getByText(/already installed on this device/)).toBeInTheDocument();
  expect(screen.queryByText(/browser’s menu/)).not.toBeInTheDocument();
});

it("says how when the browser makes no offer", async () => {
  await open();
  await act(async () => void fireEvent.click(button()!));
  expect(screen.getByText(/Is BlipIt already installed/)).toBeInTheDocument();
  expect(screen.getByText(/browser’s menu/)).toBeInTheDocument();
  expect(sendEvent).toHaveBeenCalledWith("install_pressed", { way: "steps" });
});

it("says how at the next press after the browser's window was dismissed", async () => {
  await open();
  offer(() => Promise.resolve({ outcome: "dismissed" }));
  await act(async () => void fireEvent.click(button()!));
  expect(screen.queryByText(/browser’s menu/)).not.toBeInTheDocument();
  await act(async () => void fireEvent.click(button()!));
  expect(screen.getByText(/browser’s menu/)).toBeInTheDocument();
});

it("says how when the browser refuses its own offer", async () => {
  await open();
  offer(() => Promise.reject(new Error("no")));
  await act(async () => void fireEvent.click(button()!));
  expect(screen.getByText(/browser’s menu/)).toBeInTheDocument();
});

it("explains Safari's way on an iPhone, and that progress stays behind", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS)");
  await open();
  await act(async () => void fireEvent.click(button()!));
  expect(screen.getByText("Add to Home Screen")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Back up/ })).toHaveAttribute("href", "/recover/");
});

it("offers nothing in the installed app", async () => {
  runsInstalled(true);
  await open();
  expect(button()).not.toBeInTheDocument();
});
