import { drawKit, type PlayerFeatures, type PlayerLook } from "@blipit/league";
import { expect, it } from "vitest";

import { makeBlankBatter } from "./blankPlayers";
import { initEditorState } from "./editorState";
import { withSavedHair } from "./savedHair";

const bare: PlayerLook = {
  face: "sports-male-02",
  tint: 1,
  beard: { goatee: 0, full: 0, scruff: 0 },
  height: 185,
  bulk: 0,
  softness: 0.2,
  ...drawKit("ann"),
};
const given: PlayerFeatures = { hair: "curly", hairLength: 0.3, beard: "goatee" };

it("gives a draft from before players had hair that of the saved team, except where it was picked", () => {
  const [ann, bob, cal, dan] = ["SS", "1B", "2B", "3B"].map(makeBlankBatter);
  const empty = initEditorState(undefined);
  const saved = {
    ...empty,
    lineup: [ann, bob, cal].map((player) => ({
      ...player,
      look: { ...bare, features: given, groomed: true },
    })),
  };
  const lineup = [
    { ...ann, look: bare },
    { ...bob, look: { ...bare, height: 190, features: { jaw: 1 } } },
    { ...cal, look: { ...bare, features: { hair: "shaved" as const } } },
    { ...dan, look: bare },
  ];
  const draft = { ...empty, lineup, replacedRosters: [{ lineup, bench: [], pitchers: [] }] };
  const back = withSavedHair(draft, saved);
  const looks = back.lineup.map(({ look }) => look);
  expect(looks[0]).toEqual(saved.lineup[0].look);
  expect(looks[1]).toEqual({
    ...bare,
    height: 190,
    features: { ...given, jaw: 1 },
    groomed: true,
  });
  expect(looks[2]).toEqual({ ...bare, features: { hair: "shaved" }, groomed: true });
  // Somebody new gets hair when the team is saved.
  expect(looks[3]).toEqual(bare);
  expect(back.replacedRosters![0].lineup).toEqual(back.lineup);
  expect(withSavedHair(back, saved)).toEqual(back);
});
