import { hasChosenHair } from "@blipit/league";

import type { EditorPlayer, EditorState } from "./editorState";

/** A team that was being edited when its page went away. */
type KeptDraft = {
  teamId: string;
  /** Of the saved team, so that a draft of an older version isn't brought back. */
  savedAt?: string;
  state: EditorState;
};

const key = (teamId: string | undefined) => `teamDraft:${teamId ?? "new"}`;

export const forgetDraft = (teamId: string | undefined): void => {
  try {
    sessionStorage.removeItem(key(teamId));
  } catch {
    // Storage is blocked, so nothing was kept either.
  }
};

/**
 * Keeps unsaved work in the tab's session storage, so that a reload, the browser's back button or
 * a phone that closes the tab doesn't lose it. Pass no `editedId` for a new team.
 */
export const keepDraft = (editedId: string | undefined, draft: KeptDraft): void => {
  try {
    const state = { ...draft.state, error: "" };
    sessionStorage.setItem(key(editedId), JSON.stringify({ ...draft, state }));
  } catch {
    forgetDraft(editedId);
  }
};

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

export const readDraft = (
  editedId: string | undefined,
  savedAt: string | undefined,
): KeptDraft | null => {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key(editedId)) ?? "null");
    const lists = [draft?.state?.lineup, draft?.state?.bench, draft?.state?.pitchers];
    const isWhole = Boolean(draft?.teamId) && lists.every(Array.isArray);
    return isWhole && draft.savedAt === savedAt ? draft : null;
  } catch {
    return null;
  }
};
