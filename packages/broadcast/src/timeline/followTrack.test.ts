import type { ActorSegment } from "@blipit/scene3d/timeline/types";
import { expect, it, vi } from "vitest";

import type { ActorDraft } from "./actorDraft";
import { follow } from "./followTrack";

const traveler = (role: "runner_1" | "3B" = "runner_1") => {
  const actor: Parameters<typeof follow>[0] = {
    track: { role, segments: [] },
    setsOffFrom: vi.fn<ActorDraft["setsOffFrom"]>().mockReturnValue({ at: [0, 0], yaw: 0 }),
    go: vi.fn<ActorDraft["go"]>(),
  };
  return actor;
};

it("keeps a cover on one uninterrupted run through a brief hesitation", () => {
  const cover = traveler("3B");
  const way = Array.from({ length: 31 }, (_, i) => ({
    t: i / 10,
    at: [0, Math.min(i, 14) * 0.3 + Math.max(0, i - 16) * 0.3] as const,
  }));
  follow(cover, way, { from: 0, until: 3, spot: way[30].at, then: "field_ready" });
  expect(cover.go).toHaveBeenCalledOnce();
  expect(cover.go).toHaveBeenCalledWith(
    expect.objectContaining({ t0: 0, t1: 3, then: "field_ready" }),
  );
  expect(cover.followed).toBeUndefined();
});

it("does not mark a discarded step or a move that installs no path", () => {
  const runner = traveler();
  follow(
    runner,
    [
      { t: 1, at: [0, 0] },
      { t: 1.5, at: [1.5, 0] },
    ],
    { from: 0, until: 2 },
  );
  expect(runner.go).not.toHaveBeenCalled();
  expect(runner.followed).toBeUndefined();
  follow(
    runner,
    [
      { t: 1, at: [0, 0] },
      { t: 2, at: [4, 0] },
    ],
    { from: 0, until: 3, spot: [0, 0] },
  );
  expect(runner.go).toHaveBeenCalledOnce();
  expect(runner.followed).toBeUndefined();
});

it("records the installed run after the turn without claiming the whole request", () => {
  const runner = traveler();
  const run: ActorSegment = {
    t0: 1.2,
    t1: 2,
    motion: "run",
    offset: 0,
    params: { side: "R", style: 0.5 },
  };
  vi.mocked(runner.go).mockImplementation(() => {
    runner.track.segments.push(run, { ...run, motion: "stand", t0: 2, t1: Infinity });
  });
  follow(
    runner,
    [
      { t: 1, at: [0, 0] },
      { t: 2, at: [4, 0] },
    ],
    { from: 0, until: 3 },
  );
  expect(runner.go).toHaveBeenCalledWith(expect.objectContaining({ t0: 1, t1: 2 }));
  expect(runner.followed).toEqual([{ from: 1.2, until: 2 }]);
});
