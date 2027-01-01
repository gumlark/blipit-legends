import * as React from "react";

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@shared/utils/release", () => ({ releaseOnline: vi.fn() }));

import { releaseOnline } from "@shared/utils/release";

import { CLOSED_KEY, LET_GO_MS, useServiceWorkerUpdate } from "./useServiceWorkerUpdate";

const online = { version: "99.0.0", sha: "aaaaaaa", releases: [] };
const release = vi.mocked(releaseOnline);

describe("useServiceWorkerUpdate", () => {
  // Capture the original visibilityState descriptor before any test mutates it
  // so it can be restored in afterEach, preventing cross-test state leakage.
  let originalVisibilityStateDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalVisibilityStateDescriptor = Object.getOwnPropertyDescriptor(
      document,
      "visibilityState",
    );
    vi.stubEnv("PROD", true);
    release.mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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
      release.mockResolvedValue({ ...online, sha });
      const worker = new EventTarget();
      registration.installing = worker;
      registration.dispatchEvent(new Event("updatefound"));
      registration.waiting = worker;
      await act(async () => {
        worker.dispatchEvent(new Event("statechange"));
      });
    };
    return { registration, install };
  };

  const start = async (registration: object, controller: object | null = {}) => {
    const container = Object.assign(new EventTarget(), {
      controller,
      register: vi.fn().mockResolvedValue(registration),
    });
    vi.stubGlobal("navigator", { serviceWorker: container });
    const hook = renderHook(() => useServiceWorkerUpdate());
    await act(async () => {});
    expect(container.register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    return { ...hook, container };
  };

  it("tells of a version once it waits, and still knows of it after the notice is closed", async () => {
    const { registration, install } = makeRegistration();
    const { result } = await start(registration);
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
    const { result } = await start(registration);
    await install("aaaaaaa");
    await waitFor(() => expect(result.current.isWaiting).toBe(true));
    expect(result.current.isNoticeOpen).toBe(false);
    await install("bbbbbbb");
    await waitFor(() => expect(result.current.isNoticeOpen).toBe(true));
  });

  it("tells of a version that was waiting before the page opened", async () => {
    const { registration } = makeRegistration();
    registration.waiting = new EventTarget();
    const { result } = await start(registration);
    await waitFor(() =>
      expect(result.current).toMatchObject({ isNoticeOpen: true, release: null }),
    );
  });

  it("leaves it at the button when the news can't be loaded and one was put off before", async () => {
    localStorage.setItem(CLOSED_KEY, "aaaaaaa");
    const { registration } = makeRegistration();
    registration.waiting = new EventTarget();
    const { result } = await start(registration);
    await waitFor(() => expect(result.current.isWaiting).toBe(true));
    expect(result.current.isNoticeOpen).toBe(false);
  });

  it("only finishes the update on a page that is the new version already", async () => {
    const { registration } = makeRegistration();
    const postMessage = vi.fn();
    registration.waiting = Object.assign(new EventTarget(), { postMessage });
    const { result } = await start(registration, null);
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(release).not.toHaveBeenCalled();
    expect(result.current.isWaiting).toBe(false);
  });

  it("says nothing on the first visit", async () => {
    const { registration, install } = makeRegistration("first visit");
    const { result } = await start(registration);
    await install("aaaaaaa");
    expect(release).not.toHaveBeenCalled();
    expect(result.current.isWaiting).toBe(false);
  });

  describe("updateNow()", () => {
    const reload = vi.fn();
    const setUp = async (isOnline: boolean) => {
      vi.useFakeTimers();
      vi.stubGlobal("location", { reload, search: "" });
      release.mockResolvedValue(isOnline ? online : null);
      const postMessage = vi.fn();
      const registration = Object.assign(makeRegistration().registration, {
        waiting: Object.assign(new EventTarget(), { postMessage }),
        unregister: vi.fn().mockResolvedValue(true),
      });
      const hook = await start(registration);
      act(() => void hook.result.current.updateNow());
      expect(hook.result.current.step).toBe("updating");
      expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
      const takeOver = () => {
        Object.assign(hook.container, { controller: registration.waiting });
        Object.assign(registration, { active: registration.waiting, waiting: null });
        hook.container.dispatchEvent(new Event("controllerchange"));
      };
      return { ...hook, registration, postMessage, takeOver };
    };
    const wait = () => act(() => vi.advanceTimersByTimeAsync(LET_GO_MS));
    afterEach(() => {
      vi.useRealTimers();
      reload.mockClear();
    });

    it("reloads only once even with repeated clicks, controller changes and the timeout", async () => {
      const { container, registration, result, postMessage, takeOver } = await setUp(true);
      act(() => void result.current.updateNow());
      expect(postMessage).toHaveBeenCalledOnce();
      expect(reload).not.toHaveBeenCalled();
      takeOver();
      expect(reload).toHaveBeenCalledOnce();
      await wait();
      container.dispatchEvent(new Event("controllerchange"));
      expect(reload).toHaveBeenCalledOnce();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(release).toHaveBeenCalledOnce(); // The notice only.
    });

    it("allows another attempt if the worker cannot receive the message", async () => {
      vi.stubGlobal("location", { reload, search: "" });
      const { registration } = makeRegistration();
      const postMessage = vi.fn().mockImplementationOnce(() => {
        throw new DOMException("Worker is redundant", "InvalidStateError");
      });
      registration.waiting = Object.assign(new EventTarget(), { postMessage });
      const { result } = await start(registration);
      await act(async () => result.current.updateNow());
      expect(result.current.step).toBe("failed");
      expect(reload).not.toHaveBeenCalled();
      act(() => void result.current.updateNow());
      expect(postMessage).toHaveBeenCalledTimes(2);
    });

    it("leaves the new worker registered if it takes over during the online check", async () => {
      const { takeOver, registration } = await setUp(true);
      let finish!: () => void;
      release.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(online);
          }),
      );
      await wait();
      takeOver();
      await act(async () => finish());
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).toHaveBeenCalledOnce();
    });

    it("only reloads once if takeover races the unregister response", async () => {
      const { registration, takeOver } = await setUp(true);
      registration.unregister.mockImplementationOnce(async () => {
        takeOver();
        return true;
      });
      await wait();
      expect(registration.unregister).toHaveBeenCalledOnce();
      expect(reload).toHaveBeenCalledOnce();
    });

    it("does not reload a stale shell if the waiting worker vanishes offline", async () => {
      const { registration, result, container } = await setUp(false);
      Object.assign(registration, { waiting: null });
      container.dispatchEvent(new Event("controllerchange"));
      await wait();
      expect(reload).not.toHaveBeenCalled();
      expect(result.current.step).toBe("failed");
    });

    it("leaves a newer install alone when the old update is stuck", async () => {
      const { registration, result } = await setUp(true);
      registration.installing = new EventTarget();
      await wait();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      expect(result.current.step).toBe("failed");
    });

    it("does not unregister a replacement update that arrived during the wait", async () => {
      const { registration, result } = await setUp(true);
      registration.waiting = Object.assign(new EventTarget(), { postMessage: vi.fn() });
      await wait();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      expect(result.current.step).toBe("failed");
    });

    it("does not reload a tab that declined an update when another tab takes over", async () => {
      vi.stubGlobal("location", { reload, search: "" });
      const { registration, install } = makeRegistration();
      const { result, container } = await start(registration);
      await install("aaaaaaa");
      act(() => result.current.closeNotice());
      container.dispatchEvent(new Event("controllerchange"));
      expect(reload).not.toHaveBeenCalled();
    });

    it("stops listening and cancels the fallback on unmount", async () => {
      const { unmount, container, registration } = await setUp(true);
      unmount();
      container.dispatchEvent(new Event("controllerchange"));
      await wait();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it("goes around a version that doesn't let go", async () => {
      const { registration, container } = await setUp(true);
      await wait();
      expect(registration.unregister).toHaveBeenCalledOnce();
      container.dispatchEvent(new Event("controllerchange"));
      expect(reload).toHaveBeenCalledOnce();
    });

    it("keeps the version in use without a connection, and says so", async () => {
      const { registration, result, container, postMessage, takeOver } = await setUp(false);
      await wait();
      expect(registration.unregister).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      expect(result.current.step).toBe("failed");
      container.dispatchEvent(new Event("controllerchange"));
      expect(reload).not.toHaveBeenCalled();
      act(() => void result.current.updateNow());
      expect(postMessage).toHaveBeenCalledTimes(2);
      takeOver();
      expect(reload).toHaveBeenCalledOnce();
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

  it("calls registration.update() when the tab becomes visible after SW registers", async () => {
    const mockRegistration = makeRegistration().registration;
    await start(mockRegistration);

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
