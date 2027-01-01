import { sendEvent } from "@shared/utils/analytics";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { usePlayerReport } from "./usePlayerReport";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn<typeof sendEvent>() }));

it("counts each way of choosing a player once per visit without reporting the player", () => {
  const visit = () => renderHook(() => usePlayerReport("practice"));
  const first = visit();
  expect(sendEvent).not.toHaveBeenCalled();
  first.result.current("arrow");
  first.rerender();
  first.result.current("arrow");
  first.result.current("list");
  first.result.current("window");
  first.result.current("list");
  first.unmount();
  expect(vi.mocked(sendEvent).mock.calls).toEqual([
    ["player_chosen", { where: "practice", how: "arrow" }],
    ["player_chosen", { where: "practice", how: "list" }],
    ["player_chosen", { where: "practice", how: "window" }],
  ]);
  vi.mocked(sendEvent).mockClear();
  const second = visit();
  second.result.current("arrow");
  expect(sendEvent).toHaveBeenCalledExactlyOnceWith("player_chosen", {
    where: "practice",
    how: "arrow",
  });
});
