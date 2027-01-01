import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { showStagingBanner } from "./stagingBanner";

const { setSignIn } = vi.hoisted(() => ({ setSignIn: vi.fn<(path: string | null) => void>() }));
vi.mock("@gumlark/blipit-components/staging", () => ({
  createStagingBanner: (doc: Document) => ({
    element: doc.createElement("aside"),
    setSignIn,
  }),
}));

const request = vi.fn<typeof fetch>();
const update = vi.fn();
let stop: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("navigator", {
    onLine: true,
    serviceWorker: { getRegistration: async () => ({ update }) },
  });
});

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each([
  "blipit.net",
  "legends.blipit.net",
  "localhost",
  "next.blipit.net.example.org",
  "staging.legends.blipit.net.example.org",
  "blipit-legends-git-preview-pr-9.vercel.app",
])("never adds a notice or checks sign-in on %s", (host) => {
  stop = showStagingBanner(host);
  window.dispatchEvent(new Event("focus"));
  expect(document.querySelector("aside")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ["next.blipit.net", 403],
  ["staging.blipit.net", 401],
  ["staging.legends.blipit.net", 403],
  ["staging.legends.blipit.net", 302],
] as const)("offers a separate tab on %s after %i, then checks for updates", async (host, code) => {
  const response = new Response(null, { status: code });
  if (code === 302) Object.defineProperty(response, "type", { value: "opaqueredirect" });
  request.mockResolvedValueOnce(response).mockResolvedValue(new Response());
  stop = showStagingBanner(host);
  expect(document.body.firstElementChild?.tagName).toBe("ASIDE");
  window.dispatchEvent(new Event("focus"));
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "/version.json",
    expect.objectContaining({
      redirect: "manual",
      credentials: "same-origin",
      cache: "no-store",
    }),
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(setSignIn).toHaveBeenCalledWith(
    expect.stringMatching(/^\/staging-sign-in\.html\?at=\d+$/),
  );
  window.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(0);
  expect(setSignIn).toHaveBeenLastCalledWith(null);
  expect(update).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(3600000);
  expect(request).toHaveBeenCalledTimes(3);
  expect(update).toHaveBeenCalledTimes(1);
});

it("identifies the work in progress on next", () => {
  request.mockResolvedValue(new Response());
  stop = showStagingBanner("next.blipit.net");
  expect(document.querySelector("aside")?.textContent).toBe(
    "Next · Work in progress. Test saves stay on this site.",
  );
});

it("does not turn an outage or a sleeping tab into an expired session", async () => {
  request
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValue(new Response(null, { status: 503 }));
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
  stop = showStagingBanner("staging.blipit.net");
  expect(document.querySelector("aside")).not.toBeNull();
  expect(request).not.toHaveBeenCalled();
  Object.defineProperty(navigator, "onLine", { value: true });
  window.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(0);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(request).toHaveBeenCalledTimes(1);
  hidden.mockRestore();
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(2);
  expect(setSignIn).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});
