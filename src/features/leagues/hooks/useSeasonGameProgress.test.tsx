import * as progress from "@feat/leagues/storage/seasonGameProgress";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSeasonGameProgress } from "./useSeasonGameProgress";

const play = (seasonGameId: string | undefined) =>
  renderHook(({ session }) => useSeasonGameProgress({ current: seasonGameId }, session), {
    initialProps: { session: 1 },
  });

describe("useSeasonGameProgress", () => {
  const dropClosed = vi.spyOn(progress, "dropClosedSeasonGames");
  beforeEach(() => {
    dropClosed.mockReset().mockResolvedValue(undefined);
  });

  it("tidies up the closed games whenever a season game starts", () => {
    const { rerender } = play("sg_1");
    expect(dropClosed).toHaveBeenCalledOnce();
    rerender({ session: 2 });
    expect(dropClosed).toHaveBeenCalledTimes(2);
  });

  it("does nothing for other games", () => {
    play(undefined);
    expect(dropClosed).not.toHaveBeenCalled();
  });
});
