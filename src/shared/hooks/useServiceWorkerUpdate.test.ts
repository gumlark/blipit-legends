import * as React from "react";

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: vi.fn(),
}));

import { useRegisterSW } from "virtual:pwa-register/react";

import { CLOSED_KEY, LET_GO_MS, useServiceWorkerUpdate } from "./useServiceWorkerUpdate";

const mockUseRegisterSW = vi.mocked(useRegisterSW);

describe("useServiceWorkerUpdate", () => {
  const mockSetNeedRefresh = vi.fn();
  const mockUpdateServiceWorker = vi.fn();

  // Capture the original visibilityState descriptor before any test mutates it
  // so it can be restored in afterEach, preventing cross-test state leakage.
  let originalVisibilityStateDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalVisibilityStateDescriptor = Object.getOwnPropertyDescriptor(
      document,
      "visibilityState",
    );
    vi.clearAllMocks();
    mockUseRegisterSW.mockReturnValue({
      needRefresh: [false, mockSetNeedRefresh],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: mockUpdateServiceWorker,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    if (originalVisibilityStateDescriptor) {
      Object.defineProperty(document, "visibilityState", originalVisibilityStateDescriptor);
    } else {
      delete (document as unknown as Record<string, unknown>).visibilityState;
    }
  });

  /** A registration whose workers the test installs. */
  const makeRegistration = (first: "in use" | "first visit" = "in use") => {
    const registration = Object.assign(new EventTarget(), {
      active: first === "in use" ? {} : null,
      installing: null as EventTarget | null,
      waiting: null as EventTarget | null,
      update: vi.fn().mockResolvedValue(undefined),
    });
    const install = async (sha: string) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ version: "99.0.0", sha, releases: [] })),
      );
      const worker = new EventTarget();
      registration.installing = worker;
      registration.dispatchEvent(new Event("updatefound"));
      registration.waiting = worker;
      await act(async () => {
        worker.dispatchEvent(new Event("statechange"));
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
      });
    };
    return { registration, install };
  };

  const start = (registration: object) => {
    const hook = renderHook(() => useServiceWorkerUpdate());
    const { onRegisteredSW } = mockUseRegisterSW.mock.calls[0][0]!;
    act(() => onRegisteredSW?.("/sw.js", registration as ServiceWorkerRegistration));
    return hook;
  };

  it("tells of a version once it waits, and still knows of it after the notice is closed", async () => {
    const { registration, install } = makeRegistration();
    const { result } = start(registration);
    expect(result.current).toMatchObject({ isWaiting: false, isNoticeOpen: false });
    await install("aaaaaaa");
    await waitFor(() => expect(result.current).toMatchObject({ isNoticeOpen: true }));
    act(() => result.current.closeNotice());
    expect(result.current).toMatchObject({ isWaiting: true, isNoticeOpen: false });
    act(() => result.current.openNotice());
    expect(result.current.isNoticeOpen).toBe(true);
  });

  it("tells once per version, also over a reload, and again of the next one", async () => {
    localStorage.setItem(CLOSED_KEY, "aaaaaaa");
    const { registration, install } = makeRegistration();
    const { result } = start(registration);
    await install("aaaaaaa");
    await waitFor(() => expect(result.current.isWaiting).toBe(true));
    expect(result.current.isNoticeOpen).toBe(false);
    await install("bbbbbbb");
    await waitFor(() => expect(result.current.isNoticeOpen).toBe(true));
  });

  it("tells of a version that was waiting before the page opened", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    const { registration } = makeRegistration();
    registration.waiting = new EventTarget();
    const { result } = start(registration);
    await waitFor(() =>
      expect(result.current).toMatchObject({ isNoticeOpen: true, release: null }),
    );
  });

  it("leaves it at the button when the news can't be loaded and one was put off before", async () => {
    localStorage.setItem(CLOSED_KEY, "aaaaaaa");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { registration } = makeRegistration();
    registration.waiting = new EventTarget();
    const { result } = start(registration);
    await waitFor(() => expect(result.current.isWaiting).toBe(true));
    expect(result.current.isNoticeOpen).toBe(false);
  });

  it("only finishes the update on a page that is the new version already", () => {
    vi.stubGlobal("navigator", { serviceWorker: { controller: null } });
    vi.stubGlobal("fetch", vi.fn());
    const { registration } = makeRegistration();
    const postMessage = vi.fn();
    registration.waiting = Object.assign(new EventTarget(), { postMessage });
    const { result } = start(registration);
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.isWaiting).toBe(false);
  });

  it("says nothing on the first visit", async () => {
    const { registration, install } = makeRegistration("first visit");
    const { result } = start(registration);
    await install("aaaaaaa").catch(() => {});
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.isWaiting).toBe(false);
  });

  describe("updateNow()", () => {
    const reload = vi.fn();
    const setUp = (isOnline: boolean) => {
      vi.useFakeTimers();
      const container = new EventTarget();
      vi.stubGlobal("navigator", { serviceWorker: container });
      vi.stubGlobal("location", { reload, search: "" });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          if (!isOnline) throw new TypeError("offline");
          return Response.json({ version: "99.0.0", sha: "aaaaaaa", releases: [] });
        }),
      );
      const registration = Object.assign(makeRegistration().registration, {
        waiting: new EventTarget(),
        unregister: vi.fn().mockResolvedValue(true),
      });
      const { result } = start(registration);
      act(() => void result.current.updateNow());
      expect(result.current.step).toBe("updating");
      expect(mockUpdateServiceWorker).toHaveBeenCalledWith(true);
      return { container, registration, result };
    };
    const wait = () => act(() => vi.advanceTimersByTimeAsync(LET_GO_MS));
    afterEach(() => vi.useRealTimers());

    it("reloads once the waiting version has taken over", () => {
      const { container, registration } = setUp(true);
      expect(reload).not.toHaveBeenCalled();
      container.dispatchEvent(new Event("controllerchange"));
      expect(reload).toHaveBeenCalledOnce();
      expect(registration.unregister).not.toHaveBeenCalled();
    });

    it("goes around a version that doesn't let go", async () => {
      const { registration } = setUp(true);
      await wait();
      expect(registration.unregister).toHaveBeenCalledOnce();
      expect(reload).toHaveBeenCalledOnce();
    });

    it("keeps the version in use without a connection, and says so", async () => {
      const { registration, result } = setUp(false);
      await wait();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      expect(result.current.step).toBe("failed");
    });
  });

  it("registers a visibilitychange listener and interval on mount", () => {
    const addEventListenerSpy = vi.spyOn(document, "addEventListener");
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

    renderHook(() => useServiceWorkerUpdate());

    expect(addEventListenerSpy).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60 * 60 * 1000);

    addEventListenerSpy.mockRestore();
    setIntervalSpy.mockRestore();
  });

  it("removes the visibilitychange listener and clears the interval on unmount", () => {
    const removeEventListenerSpy = vi.spyOn(document, "removeEventListener");
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");

    const { unmount } = renderHook(() => useServiceWorkerUpdate());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(clearIntervalSpy).toHaveBeenCalled();

    removeEventListenerSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it("calls registration.update() when the tab becomes visible after SW registers", () => {
    const mockRegistration = makeRegistration()
      .registration as unknown as ServiceWorkerRegistration;

    let capturedOnRegistered: ((swUrl: string, reg: ServiceWorkerRegistration) => void) | undefined;
    mockUseRegisterSW.mockImplementation((options) => {
      capturedOnRegistered = options?.onRegisteredSW;
      return {
        needRefresh: [false, mockSetNeedRefresh],
        offlineReady: [false, vi.fn()],
        updateServiceWorker: mockUpdateServiceWorker,
      };
    });

    renderHook(() => useServiceWorkerUpdate());

    // Simulate SW registration — stores it in the ref
    act(() => capturedOnRegistered?.("/sw.js", mockRegistration));

    // Simulate tab becoming visible
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(mockRegistration.update).toHaveBeenCalled();
  });

  it("does not throw when visibilitychange fires before the SW registers", () => {
    renderHook(() => useServiceWorkerUpdate());

    // No registration set yet — ref is undefined; should be a safe no-op
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    expect(() => document.dispatchEvent(new Event("visibilitychange"))).not.toThrow();
  });
});
