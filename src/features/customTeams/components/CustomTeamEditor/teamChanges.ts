import { teamColorsOf } from "@shared/utils/teamColors";

import type { EditorProblem, EditorState } from "./editorState";
import { editorStateToCreateInput, listEditorProblems, listTeamInfoProblems } from "./editorState";

const rosterText = ({ lineup, bench, pitchers }: EditorState): string =>
  JSON.stringify([lineup, bench, pitchers]);

/** Everything the user can change, to tell whether anything did. */
export const draftText = (state: EditorState): string => {
  const { name, abbreviation, city, colors, mascot, logoOnUniforms, jersey } = state;
  return JSON.stringify([
    [name, abbreviation, city, colors, mascot, logoOnUniforms, jersey],
    rosterText(state),
  ]);
};

/** What is different from the saved team, compared by content: an edit that was undone is none. */
export const changesTo = (teamId: string, state: EditorState, saved: EditorState) => {
  const shown = teamColorsOf({ id: teamId, colors: state.colors });
  const before = teamColorsOf({ id: teamId, colors: saved.colors });
  const { jersey } = state;
  const now = { name: state.name.trim(), city: state.city.trim() };
  const abbreviation = state.abbreviation.trim().toUpperCase();
  return {
    colors: shown.primary !== before.primary || shown.secondary !== before.secondary,
    logo: state.mascot !== saved.mascot || state.logoOnUniforms !== saved.logoOnUniforms,
    jersey: jersey?.front !== saved.jersey?.front || jersey?.stripes !== saved.jersey?.stripes,
    info: {
      ...(now.name !== saved.name.trim() && { name: now.name }),
      ...(abbreviation !== saved.abbreviation.trim().toUpperCase() && { abbreviation }),
      ...(now.city !== saved.city.trim() && { city: now.city }),
    },
    /** A team saved without pitchers can still be changed: only a game needs one. */
    hadNoPitchers: saved.pitchers.length === 0,
    // Adding a player always counts: removing an imported one again still has to reach the database.
    roster: Boolean(state.playerAdded) || rosterText(state) !== rosterText(saved),
  };
};

export type TeamChanges = ReturnType<typeof changesTo>;

/**
 * Without a change to the players, saving leaves the roster out. A team in an active season can
 * then still change its colors, logo and jersey, and an imported one with roster problems its
 * names too.
 */
export const leavesRosterOut = ({ colors, logo, jersey, info, roster }: TeamChanges): boolean =>
  !roster && (colors || logo || jersey || Object.keys(info).length > 0);

const nameProblem = (
  name: string,
  takenNames: ReadonlySet<string>,
  hiddenNames: readonly string[],
): EditorProblem[] =>
  takenNames.has(name.trim().toLowerCase())
    ? [
        {
          text: hiddenNames.includes(name.trim().toLowerCase())
            ? `You have a hidden team called ${name.trim()}. Bring it back in Manage Teams, or pick another name.`
            : `You already have a team called ${name.trim()}. Pick another name.`,
          part: "name",
          field: "ct-name",
        },
      ]
    : [];

/**
 * What has to be fixed before this can be saved. Leave out the changes for a new team.
 *
 * @param takenNames Of the other teams, in lower case.
 * @param hiddenNames Those of hidden teams, which the user doesn't see on the list.
 */
export const problemsOf = (
  state: EditorState,
  changes: TeamChanges | undefined,
  takenNames: ReadonlySet<string>,
  hiddenNames: readonly string[] = [],
): EditorProblem[] => {
  const isRenamed = !changes || changes.info.name !== undefined;
  const taken = isRenamed ? nameProblem(state.name, takenNames, hiddenNames) : [];
  if (!changes || !leavesRosterOut(changes)) {
    const others = listEditorProblems(state);
    const isAllowed = ({ list }: EditorProblem) => changes?.hadNoPitchers && list === "pitchers";
    return [...taken, ...others.filter((problem) => !isAllowed(problem))];
  }
  return Object.keys(changes.info).length > 0 ? [...taken, ...listTeamInfoProblems(state)] : [];
};

/** Fields of `updateTeam` for a saved team. */
export const updatesFor = (state: EditorState, changes: TeamChanges, saved: EditorState) => {
  const seenIds = [...saved.lineup, ...saved.bench, ...saved.pitchers].map(({ id }) => id);
  const input = editorStateToCreateInput(state);
  return {
    ...changes.info,
    ...(changes.colors && { colors: input.colors }),
    ...(changes.logo && { logo: input.logo ?? null }),
    ...(changes.jersey && { jersey: input.jersey ?? null }),
    ...(changes.roster && { roster: { ...input.roster, seenIds } }),
  };
};
