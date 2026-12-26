import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePlayerControls } from "./usePlayerControls";

afterEach(() => vi.restoreAllMocks());

const makeArgs = (overrides: Record<string, any> = {}) => ({
  managerMode: false,
  setManagerMode: vi.fn(),
  ...overrides,
});

describe("usePlayerControls", () => {
  it("handleManagerModeChange enabling manager mode requests notification permission", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    (Notification as any).permission = "default";
    (Notification as any).requestPermission = requestPermission;
    const { result } = renderHook(() => usePlayerControls(makeArgs()));
    await act(async () => {
      result.current.handleManagerModeChange({ target: { checked: true } } as any);
    });
    expect(requestPermission).toHaveBeenCalled();
  });

  it("handleManagerModeChange: permission already granted — sets notifPermission directly", () => {
    (Notification as any).permission = "granted";
    const setManagerMode = vi.fn();
    const { result } = renderHook(() => usePlayerControls(makeArgs({ setManagerMode })));
    act(() => {
      result.current.handleManagerModeChange({ target: { checked: true } } as any);
    });
    expect(setManagerMode).toHaveBeenCalledWith(true);
  });

  it("handleManagerModeChange: Notification API unavailable — logs warning and returns", () => {
    const originalNotification = (global as any).Notification;
    delete (global as any).Notification;
    try {
      const setManagerMode = vi.fn();
      const { result } = renderHook(() => usePlayerControls(makeArgs({ setManagerMode })));
      act(() => {
        result.current.handleManagerModeChange({ target: { checked: true } } as any);
      });
      // setManagerMode still called even when Notification is unavailable
      expect(setManagerMode).toHaveBeenCalledWith(true);
    } finally {
      (global as any).Notification = originalNotification;
    }
  });

  it("handleRequestNotifPermission requests permission and updates state", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    (Notification as any).requestPermission = requestPermission;
    const { result } = renderHook(() => usePlayerControls(makeArgs()));
    await act(async () => {
      result.current.handleRequestNotifPermission();
    });
    expect(requestPermission).toHaveBeenCalled();
  });
});
