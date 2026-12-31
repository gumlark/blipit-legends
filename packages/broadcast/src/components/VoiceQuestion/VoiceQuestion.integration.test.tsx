import * as React from "react";

import { theme } from "@shared/theme";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PackState, VoicePack } from "../../booth/voice/pack";

const pack = vi.hoisted(() => {
  const listeners = new Set<(state: PackState) => void>();
  let state: PackState = { status: "available", bytes: 40_000_000 };
  const set = (next: PackState) => {
    state = next;
    listeners.forEach((listener) => listener(next));
  };
  return {
    set,
    download: vi.fn<VoicePack["download"]>(
      (signal) =>
        new Promise<PackState>((resolve) => {
          set({ status: "downloading", loaded: 10_000_000, bytes: 40_000_000 });
          signal?.addEventListener("abort", () => {
            set({ status: "available", bytes: 40_000_000 });
            resolve(state);
          });
        }),
    ),
    api: {
      files: () => ["a.mp3"],
      read: async () => new Blob(),
      getState: () => state,
      subscribe: (listener: (state: PackState) => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      check: async () => state,
      remove: async () => set({ status: "available", bytes: 40_000_000 }),
    },
  };
});
vi.mock("../../booth/voice/pack", () => ({
  createVoicePack: () => ({ ...pack.api, download: pack.download }) satisfies VoicePack,
}));
const booth = vi.hoisted(() => ({ recorded: false }));
vi.mock("../../booth/recorded/index", () => ({
  recordings: () => ({
    ready: async () => undefined,
    all: () => ["a.mp3"],
    covers: () => booth.recorded,
  }),
}));

import { stopStudioVoices } from "../../voices/studioVoices";
import VoicePackSection from "../VoicePackSection";
import VoiceQuestion from ".";

const connect = (connection?: { type?: string; saveData?: boolean }) => {
  const source = connection && Object.assign(new EventTarget(), connection);
  Object.defineProperty(navigator, "connection", { value: source, configurable: true });
  return (type: string) =>
    act(async () => {
      Object.assign(source!, { type });
      source!.dispatchEvent(new Event("change"));
    });
};
const show = async (component = <VoiceQuestion />) => {
  render(<ThemeProvider theme={theme}>{component}</ThemeProvider>);
  await act(async () => undefined);
};
const press = (name: RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const answer = () => JSON.parse(localStorage.getItem("broadcastSettings") ?? "{}").studioVoices;

describe("studio voice prompts with real settings, connection changes and the download service", () => {
  beforeEach(() => {
    localStorage.clear();
    pack.download.mockClear();
    pack.set({ status: "available", bytes: 40_000_000 });
    connect();
  });
  afterEach(async () => {
    await act(async () => {
      stopStudioVoices();
    });
  });

  it("does not ask where the announcers are recorded", async () => {
    booth.recorded = true;
    await show();
    expect(screen.queryByTestId("voice-question")).toBeNull();
    booth.recorded = false;
  });

  it("offers an immediate download but no Wi-Fi wait without connection details on New Game", async () => {
    await show(<VoicePackSection />);
    expect(screen.getByRole("button", { name: /^Download/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Wi-Fi/i })).toBeNull();
  });

  it("resumes the New Game download only after Wi-Fi returns", async () => {
    const change = connect({ type: "cellular", saveData: false });
    await show(<VoicePackSection />);
    await press(/Wi-Fi/i);
    expect(screen.getByRole("status")).toHaveTextContent(/when you.re on Wi-Fi/);
    expect(pack.download).not.toHaveBeenCalled();
    await change("wifi");
    expect(screen.getByRole("progressbar")).toBeVisible();
    const first = pack.download.mock.calls[0][0];
    await change("cellular");
    expect(first?.aborted).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(/when you.re on Wi-Fi/);
    expect(pack.download).toHaveBeenCalledTimes(1);
    await change("wifi");
    expect(pack.download).toHaveBeenCalledTimes(2);
    expect(pack.download.mock.calls[1][0]?.aborted).toBe(false);
    act(() => pack.set({ status: "ready", bytes: 40000000 }));
    expect(screen.getByRole("status")).toHaveTextContent("Studio voices are downloaded");
  });

  it("stops a download on New Game, reports a missing file and retries", async () => {
    await show(<VoicePackSection />);
    await press(/^Download/);
    expect(screen.getByRole("progressbar")).toBeVisible();
    await press(/Stop download/);
    expect(pack.download.mock.calls[0][0]?.aborted).toBe(true);
    const fail: PackState = {
      status: "failed",
      bytes: 40000000,
      message: "Could not download model.part0",
    };
    const ready: PackState = { status: "ready", bytes: 40000000 };
    pack.download
      .mockImplementationOnce(async () => {
        pack.set(fail);
        return fail;
      })
      .mockImplementationOnce(async () => {
        pack.set(ready);
        return ready;
      });
    await press(/^Download/);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The download stopped: Could not download model.part0.",
    );
    await press(/Try again/);
    expect(pack.download).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("status")).toHaveTextContent("Studio voices are downloaded");
  });

  it("downloads nothing before an answer, even on Wi-Fi", async () => {
    connect({ type: "wifi" });
    await show();
    expect(screen.getByRole("button", { name: "Download (40 MB)" })).toBeInTheDocument();
    expect(pack.download).not.toHaveBeenCalled();
  });

  it("goes away for good after Later", async () => {
    await show();
    // Without connection details, waiting for Wi-Fi would be an empty promise.
    expect(screen.queryByRole("button", { name: /wi-fi/i })).toBeNull();
    await press(/^later$/i);
    expect(screen.queryByTestId("voice-question")).toBeNull();
    expect(answer()).toBe("no");
  });

  it("shows the download it started, and stops it", async () => {
    await show();
    await press(/^download/i);
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "10000000");
    await press(/stop/i);
    expect(pack.api.getState().status).toBe("available");
    expect(screen.queryByTestId("voice-question")).toBeNull();
    expect(answer()).toBe("no");
  });

  it("waits for Wi-Fi, and pauses when it is lost", async () => {
    const change = connect({ type: "cellular" });
    await show();
    await press(/wi-fi/i);
    expect(pack.download).not.toHaveBeenCalled();
    await change("wifi");
    expect(pack.download).toHaveBeenCalledTimes(1);
    await change("cellular");
    expect(pack.api.getState().status).toBe("available");
    expect(answer()).toBe("wifi");
  });

  it("does not treat Wi-Fi with data saver on as free", async () => {
    connect({ type: "wifi", saveData: true });
    await show();
    await press(/wi-fi/i);
    expect(pack.download).not.toHaveBeenCalled();
  });
});
