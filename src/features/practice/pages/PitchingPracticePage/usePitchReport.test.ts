import { setGameMoment } from "@shared/utils/gameMoment";
import { holdMenuMusic } from "@shared/utils/menuMusic";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PracticeReport } from "../../utils/practiceReport";
import { usePitchReport } from "./usePitchReport";

vi.mock("@shared/utils/gameMoment", () => ({ setGameMoment: vi.fn<typeof setGameMoment>() }));
vi.mock("@shared/utils/menuMusic", () => ({ holdMenuMusic: vi.fn<typeof holdMenuMusic>() }));
vi.mock("@shared/utils/analytics", () => ({
  sendEvent: vi.fn<typeof import("@shared/utils/analytics").sendEvent>(),
}));
vi.mock("../../utils/practiceReport");

it("leaves out hidden time, cancels held throws and detaches on exit", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const cancel = vi.fn();
  try {
    const view = renderHook((active: boolean) => usePitchReport(cancel, active), {
      initialProps: true,
    });
    expect(setGameMoment).toHaveBeenCalledWith("practice");
    expect(holdMenuMusic).toHaveBeenCalledWith(true);
    expect(PracticeReport).toHaveBeenCalledWith("pitching", "real");
    const initial = view.result.current.current!;
    view.rerender(false);
    expect(setGameMoment).toHaveBeenLastCalledWith(null);
    view.rerender(true);
    expect(setGameMoment).toHaveBeenLastCalledWith("practice");
    expect(view.result.current.current).toBe(initial);
    clock.mockReturnValue(3000);
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pagehide"));
    clock.mockReturnValue(15000);
    window.dispatchEvent(new Event("pageshow"));
    clock.mockReturnValue(16000);
    view.unmount();
    expect(vi.mocked(initial.watched).mock.calls).toEqual([[2], [1]]);
    expect(initial.send).toHaveBeenCalledTimes(3);
    expect(setGameMoment).toHaveBeenLastCalledWith(null);
    expect(holdMenuMusic).toHaveBeenLastCalledWith(false);
    cancel.mockClear();
    window.dispatchEvent(new Event("blur"));
    expect(cancel).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
