import * as React from "react";

import { theme } from "@shared/theme";
import { act, render } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Ball from ".";
import { ClassicPlayback, useClassicControls } from "./Playback";
import { ClassicPlay } from "./useClassicPlay";

const tape = vi.hoisted(() => ({ seq: 0, reduced: false, hidden: false }));
vi.mock("@feat/gameplay/context/index", () => ({
  usePlayEvents: () => [
    {
      kind: "pitch",
      seq: tape.seq,
      recorded: { flight: { arrives: 0.4, release: [-1, 2, -17], crossing: [1, 1, 0] }, steps: [] },
    },
  ],
}));
vi.mock("@shared/hooks/useMediaQuery", () => ({ useMediaQuery: () => tape.reduced }));
vi.mock("@feat/gameplay/hooks/useAway", () => ({ useOutOfView: () => tape.hidden }));

const Controls = ({ paused, speed }: { paused: boolean; speed: number }) => {
  useClassicControls(paused, speed);
  return null;
};

const field = (paused = false, speed = 700) => (
  <ThemeProvider theme={theme}>
    <ClassicPlayback>
      <Controls paused={paused} speed={speed} />
      <svg>
        <ClassicPlay>
          <Ball />
        </ClassicPlay>
      </svg>
    </ClassicPlayback>
  </ThemeProvider>
);

describe("Classic field clock", () => {
  let pending: FrameRequestCallback | undefined;
  let now: number;
  beforeEach(() => {
    tape.seq = 0;
    tape.hidden = tape.reduced = false;
    now = 0;
    pending = undefined;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      pending = fn;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      pending = undefined;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const advance = (ms: number) => {
    now += ms;
    const next = pending;
    pending = undefined;
    act(() => next?.(now));
  };
  it("only plays new events and freezes in place while paused or hidden", () => {
    const { container, rerender } = render(field());
    const marker = () => container.querySelector("g");
    expect(marker()).toBeNull();
    tape.seq++;
    rerender(field());
    expect(marker()?.getAttribute("aria-hidden")).toBe("true");
    advance(200);
    expect(marker()?.getAttribute("transform")).toBe("translate(0 -8.5)");
    rerender(field(true));
    expect(pending).toBeUndefined();
    advance(9000);
    tape.hidden = true;
    rerender(field());
    expect(pending).toBeUndefined();
    tape.hidden = false;
    rerender(field(false, 150));
    advance(75);
    expect(marker()).not.toBeNull();
    advance(125);
    expect(marker()).toBeNull();
    expect(pending).toBeUndefined();
  });
  it("settles immediately without replaying on exit from instant or reduced motion", () => {
    const { container, rerender } = render(field(false, 0));
    tape.seq++;
    rerender(field(false, 0));
    rerender(field());
    expect(container.querySelector("g")).toBeNull();
    tape.seq++;
    rerender(field());
    expect(pending).toBeDefined();
    tape.reduced = true;
    rerender(field());
    expect(pending).toBeUndefined();
    tape.reduced = false;
    rerender(field());
    expect(container.querySelector("g")).toBeNull();
  });
});
