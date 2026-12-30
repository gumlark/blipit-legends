import { hasChosenHair } from "@blipit/league";

import type { EditorPlayer, EditorState } from "./editorState";

/**
 * A draft from before players were given hair, on the team as it is saved now. The team's date
 * stays the same when that happens, so the draft still counts. Hair picked in the draft wins.
 */
export const withSavedHair = (draft: EditorState, saved: EditorState): EditorState => {
  const players: EditorPlayer[] = [...saved.lineup, ...saved.bench, ...saved.pitchers];
  const looks = new Map(players.map(({ id, look }) => [id, look]));
  const groomed = <T extends EditorPlayer>(player: T): T => {
    const own = looks.get(player.id);
    if (!own?.groomed || !player.look || player.look.groomed) return player;
    const features = hasChosenHair(player.look)
      ? player.look.features
      : { ...own.features, ...player.look.features };
    return { ...player, look: { ...player.look, ...(features && { features }), groomed: true } };
  };
  const all = ({
    lineup,
    bench,
    pitchers,
  }: Pick<EditorState, "lineup" | "bench" | "pitchers">) => ({
    lineup: lineup.map(groomed),
    bench: bench.map(groomed),
    pitchers: pitchers.map(groomed),
  });
  const { replacedRosters } = draft;
  return {
    ...draft,
    ...all(draft),
    ...(replacedRosters && { replacedRosters: replacedRosters.map(all) }),
  };
};
