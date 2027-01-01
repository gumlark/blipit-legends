import { expect, it, vi } from "vitest";

import { planFall } from "./knockedDown";
import { runner } from "./runner.testHelper";
import { prepareFalls, sampleRoot, toWorld, travelTable } from "./sampling";
import { startedRapier } from "./startedRapier";

vi.mock(
  "./startedRapier",
  (): Pick<typeof import("./startedRapier"), "startedRapier"> => ({ startedRapier: vi.fn() }),
);
vi.mock(
  "./knockedDown",
  (): Pick<typeof import("./knockedDown"), "planFall"> => ({ planFall: vi.fn() }),
);

it("does not plan a fall without a loaded solver, and submits only recorded impacts once it is ready", () => {
  const track = runner([0, -40]);
  const down = { t: 1, until: 3, push: [2, 3], velocity: [0, 4] } as const;
  track.knockedDown = [down];
  track.physique.height = 1.05;
  const players = [runner([1, -40]), track];
  vi.mocked(startedRapier).mockReturnValueOnce(null);
  prepareFalls(players);
  expect(planFall).not.toHaveBeenCalled();
  vi.mocked(startedRapier, { partial: true }).mockReturnValue({});
  prepareFalls(players);
  expect(planFall).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
    down,
    expect.objectContaining({ size: 1.05 }),
  );
  const actor = vi.mocked(planFall).mock.calls[0][2];
  expect(actor.rootAt(1).at[1]).toBeCloseTo(-38, 7);
});

it("maps a foot to the actual position, scale and heading along a turning route", () => {
  const track = runner([0, -40]);
  track.path = [
    { t: 0, at: [0, -40], yaw: 0 },
    { t: 1, at: [0, -37], yaw: Math.PI / 2 },
    { t: 2, at: [4, -37], yaw: Math.PI / 2 },
  ];
  expect(travelTable(track)).toEqual([0, 3, 7]);
  const root = sampleRoot(track, 1.5);
  expect(root).toMatchObject({ at: [2, -37], speed: 4, travelled: 5 });
  expect(toWorld(root, 1.1, [0.1, 0, 0.2])).toEqual([
    expect.closeTo(2.22, 7),
    0,
    expect.closeTo(-37.11, 7),
  ]);
});
