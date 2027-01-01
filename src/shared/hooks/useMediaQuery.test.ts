import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useMediaQuery } from "./useMediaQuery";

it("switches picker layouts on resize and stops listening when the picker closes", () => {
  let wide = false;
  const query: MediaQueryList = {
    media: "(min-width: 900px)",
    get matches() {
      return wide;
    },
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  const match = vi.fn<typeof window.matchMedia>(() => query);
  vi.stubGlobal("matchMedia", match);
  try {
    const { result, unmount } = renderHook(() => useMediaQuery("@media " + query.media));
    expect(match).toHaveBeenCalledWith(query.media);
    expect(result.current).toBe(false);
    const change = vi.mocked(query.addEventListener).mock.calls[0]![1];
    expect(query.addEventListener).toHaveBeenCalledWith("change", expect.any(Function));
    wide = true;
    act(() => {
      if (typeof change === "function") change(new Event("change"));
    });
    expect(result.current).toBe(true);
    unmount();
    expect(query.removeEventListener).toHaveBeenCalledWith("change", change);
  } finally {
    vi.unstubAllGlobals();
  }
});
