import * as React from "react";

import { theme } from "@shared/theme";
import { lastCrash } from "@shared/utils/crashReport";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ErrorBoundary, isChunkLoadError } from "./ErrorBoundary";

/** Helper component that throws on first render. */
const Thrower: React.FunctionComponent<{ message?: string }> = ({ message }) => {
  if (message) throw new Error(message);
  return <div>Safe content</div>;
};

describe("isChunkLoadError", () => {
  it("returns true for ChunkLoadError name", () => {
    const err = new Error("some chunk error");
    err.name = "ChunkLoadError";
    expect(isChunkLoadError(err)).toBe(true);
  });

  it("returns true for ChunkLoadError in message", () => {
    expect(isChunkLoadError(new Error("ChunkLoadError: loading chunk 42 failed"))).toBe(true);
  });

  it("returns true for 'Loading chunk N failed' message", () => {
    expect(isChunkLoadError(new Error("Loading chunk 7 failed."))).toBe(true);
  });

  it("returns true for 'Failed to fetch dynamically imported module'", () => {
    expect(
      isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/foo.js")),
    ).toBe(true);
  });

  it("returns true for 'error loading dynamically imported module' (case-insensitive)", () => {
    expect(
      isChunkLoadError(new Error("Error loading dynamically imported module /assets/bar.js")),
    ).toBe(true);
  });

  it("returns true for 'Unable to preload CSS'", () => {
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/main.css"))).toBe(true);
  });

  it("returns true for a plain string value", () => {
    expect(isChunkLoadError("ChunkLoadError: failed")).toBe(true);
  });

  it("returns false for a generic runtime error", () => {
    expect(isChunkLoadError(new Error("test error message"))).toBe(false);
  });

  it("returns false for a DB/schema mismatch error", () => {
    expect(isChunkLoadError(new Error("RxError DB6: schema hash mismatch"))).toBe(false);
  });

  it("returns false for null/undefined", () => {
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

const deleteRawDatabases = vi.hoisted(() => vi.fn());
vi.mock("@storage/rawIndexedDb", () => ({ deleteRawDatabases }));

const reload = vi.fn();
const assign = vi.fn();

const crash = (message: string) =>
  render(
    <ThemeProvider theme={theme}>
      <ErrorBoundary>
        <Thrower message={message} />
      </ErrorBoundary>
    </ThemeProvider>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("ErrorBoundary", () => {
  beforeEach(() => {
    // Suppress the expected React error boundary console output in tests.
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("location", { ...window.location, hostname: "blipit.net", reload, assign });
    vi.clearAllMocks();
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders children when no error is thrown", () => {
    crash("");
    expect(screen.getByText("Safe content")).toBeVisible();
  });

  it("says that nothing was deleted, and offers a reload and the home page", () => {
    crash("x is not a function");
    const title = screen.getByRole("heading", { level: 1, name: "Something went wrong" });
    expect(title).toHaveFocus();
    expect(screen.getByText(/didn't delete any teams, saves or stats/)).toBeVisible();
    expect(screen.queryByText(/corrupted/)).toBeNull();
    press("Reload");
    expect(reload).toHaveBeenCalledOnce();
    press("Go to the home page");
    expect(assign).toHaveBeenCalledWith("/");
  });

  it("tells of an update when a part of the game didn't load", () => {
    crash("Loading chunk 3 failed.");
    expect(screen.getByText(/this usually happens after an update/i)).toBeVisible();
  });

  it("still shows when the error's message is not text", () => {
    const ThrowNumber = () => {
      throw Object.assign(new Error(), { message: 5 });
    };
    render(
      <ThemeProvider theme={theme}>
        <ErrorBoundary>
          <ThrowNumber />
        </ErrorBoundary>
      </ThemeProvider>,
    );
    expect(screen.getByTestId("crash-screen")).toBeVisible();
  });

  it("links to the GitHub form and to email, without names from the error", () => {
    crash("The Springfield Secrets have no pitcher");
    const github = screen.getByRole("link", { name: "on GitHub" });
    expect(github).toHaveAttribute("target", "_blank");
    const { searchParams } = new URL(github.getAttribute("href")!);
    expect(searchParams.get("template")).toBe("bug_report.yml");
    expect(searchParams.get("details")).toContain("Source: error-boundary");
    expect(searchParams.get("details")).toContain("Version: ");
    const email = screen.getByRole("link", { name: "hello@gumlark.com" });
    expect(decodeURIComponent(email.getAttribute("href")!)).toContain("Error: Error:");
    expect(document.body.innerHTML).not.toMatch(/Springfield/);
  });

  describe("the crash report", () => {
    const writeText = vi.fn();
    beforeEach(() => vi.stubGlobal("navigator", { ...navigator, onLine: true, userAgent: "Test browser", clipboard: { writeText } })); // prettier-ignore

    it("is copied, and kept for after the reload", async () => {
      writeText.mockResolvedValue(undefined);
      crash("teams is not iterable");
      press("Copy crash report");
      expect(await screen.findByText(/^Copied/)).toBeVisible();
      const [report] = writeText.mock.lastCall!;
      expect(report).toContain("Error: Error: teams is not iterable");
      expect(report).toContain("Browser: Test browser");
      expect(report).toMatch(/On the page:\nat Thrower/);
      expect(lastCrash()?.report).toBe(report);
    });

    it("is marked on the page when the browser doesn't let us copy", async () => {
      writeText.mockRejectedValue(new Error("no"));
      crash("teams is not iterable");
      press("Copy crash report");
      expect(await screen.findByText(/could not be copied by itself/)).toBeVisible();
      expect(screen.getByRole("region", { name: "Crash report" })).toBeVisible();
      expect(window.getSelection()!.toString()).toContain("teams is not iterable");
    });
  });

  it("downloads the game again without touching the saves", async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    const deleteCache = vi.fn().mockResolvedValue(true);
    const serviceWorker = { getRegistrations: async () => [{ unregister }] };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
    vi.stubGlobal("caches", { keys: async () => ["one", "two"], delete: deleteCache });
    crash("x is not a function");
    press("Download the game again");
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(unregister).toHaveBeenCalled();
    expect(deleteCache).toHaveBeenCalledTimes(2);
    expect(deleteRawDatabases).not.toHaveBeenCalled();
  });

  describe("erasing everything", () => {
    it("asks first, and does nothing when the player keeps the data", () => {
      crash("x is not a function");
      press(/^Erase my data/);
      expect(screen.getByRole("alertdialog")).toHaveTextContent("permanently deletes every team");
      press("Keep my data");
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(deleteRawDatabases).not.toHaveBeenCalled();
    });

    it("erases after the question, and starts over", async () => {
      localStorage.setItem("managerMode", "true");
      crash("x is not a function");
      press(/^Erase my data/);
      press("Erase everything");
      await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
      expect(deleteRawDatabases).toHaveBeenCalledOnce();
      expect(localStorage.getItem("managerMode")).toBeNull();
    });

    it("says so when it fails", async () => {
      deleteRawDatabases.mockRejectedValueOnce(new Error("blocked"));
      crash("x is not a function");
      press(/^Erase my data/);
      press("Erase everything");
      expect(await screen.findByText(/Not everything could be erased/)).toBeVisible();
      expect(assign).not.toHaveBeenCalled();
    });
  });
});
