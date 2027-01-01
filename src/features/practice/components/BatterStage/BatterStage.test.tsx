import UniformModel from "@blipit/broadcast/components/UniformModel";
import PlayerStage from "@shared/components/PlayerStage";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import BatterStage from ".";

vi.mock("@blipit/broadcast/components/UniformModel", () => ({
  default: vi.fn<typeof UniformModel>(() => null),
}));
vi.mock("@shared/components/PlayerStage", () => ({
  default: vi.fn<typeof PlayerStage>(({ picture }) => <>{picture}</>),
}));
vi.mock(
  "@blipit/broadcast/support",
  (): Pick<typeof import("@blipit/broadcast/support"), "canRun3D"> => ({ canRun3D: () => true }),
);
vi.mock("@shared/utils/savesData", (): typeof import("@shared/utils/savesData") => ({
  savesData: () => false,
}));
vi.mock("@shared/hooks/useMediaQuery", () => ({
  useMediaQuery: vi.fn<typeof import("@shared/hooks/useMediaQuery").useMediaQuery>(() => false),
}));
vi.mock("@feat/customTeams/components/CustomTeamEditor/playerPhotos", () => ({
  takePhotos:
    vi.fn<typeof import("@feat/customTeams/components/CustomTeamEditor/playerPhotos").takePhotos>(),
}));

it("shows a glove on the pitcher's stage and offers the pitching staff with throwing sides and ratings", () => {
  const left = makePlayer({
    id: "left",
    role: "pitcher",
    handedness: "L",
    pitching: { control: 61, velocity: 52, movement: 48, stamina: 39 },
  });
  const right = makePlayer({ id: "right", role: "pitcher", handedness: "R" });
  const batter = makePlayer({ id: "hitter" });
  const pitchers = [left, right];
  const team = makeTeam({
    id: "team",
    roster: { schemaVersion: 1, lineup: [batter], bench: [], pitchers },
  });
  const onChoose = vi.fn();
  const view = render(
    <BatterStage team={team} batter={left} batters={pitchers} pitching onChoose={onChoose} />,
  );
  const stage = vi.mocked(PlayerStage).mock.calls.at(-1)![0];
  expect(stage["aria-label"]).toBe("Pitcher");
  expect(stage.who?.groups).toHaveLength(1);
  expect(stage.who?.groups).toMatchObject([
    {
      title: "Pitchers",
      people: [
        { id: left.id, detail: "Throws left", aside: ["Velocity 52", "Control 61", "Movement 48"] },
        { id: right.id, detail: "Throws right" },
      ],
    },
  ]);
  expect(vi.mocked(UniformModel).mock.calls.at(-1)![0].players).toMatchObject([
    { holds: "glove", side: "L" },
  ]);
  view.rerender(<BatterStage team={team} batter={batter} batters={[batter]} onChoose={onChoose} />);
  expect(vi.mocked(PlayerStage).mock.calls.at(-1)![0]["aria-label"]).toBe("Batter");
  expect(vi.mocked(UniformModel).mock.calls.at(-1)![0].players).toMatchObject([
    { holds: "bat", side: "R" },
  ]);
});
