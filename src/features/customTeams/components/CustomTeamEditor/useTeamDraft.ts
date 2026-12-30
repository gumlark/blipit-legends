import * as React from "react";

import { generateTeamId } from "@storage/generateId";
import type { TeamWithRoster } from "@storage/types";

import { historyReducer, startHistory } from "./editorHistory";
import type { EditorAction } from "./editorState";
import { initEditorState } from "./editorState";
import { forgetDraft, hasOutdatedDraft, keepDraft, readDraft } from "./keptDraft";
import { withSavedHair } from "./savedHair";
import { draftText } from "./teamChanges";
import type { EditorPart } from "./useEditorPlace";

type Options = {
  part: EditorPart;
  /** False while another tab has this draft open. */
  onDevice: boolean;
};

/** The team as it is being edited, kept on the device until it is saved or thrown away. */
export const useTeamDraft = (team: TeamWithRoster | undefined, { part, onDevice }: Options) => {
  const editedId = team?.id;
  const [savedState] = React.useState(() => initEditorState(team));
  const [kept, setKept] = React.useState(() => {
    const draft = readDraft(editedId, team?.updatedAt, { onDevice });
    return draft && { ...draft, state: withSavedHair(draft.state, savedState) };
  });
  const [lostChanges] = React.useState(() =>
    hasOutdatedDraft(editedId, team?.updatedAt, { onDevice }),
  );
  const [history, change] = React.useReducer(
    historyReducer,
    kept?.state ?? savedState,
    startHistory,
  );
  const { state } = history;
  const dispatch = React.useCallback(
    (action: EditorAction) => change({ type: "DO", action, at: Date.now() }),
    [],
  );
  const undo = React.useCallback(() => change({ type: "UNDO" }), []);
  const redo = React.useCallback(() => change({ type: "REDO" }), []);
  // A new team gets its id up front, because its automatic colors come from it.
  const [newTeamId] = React.useState(() => kept?.teamId ?? generateTeamId());
  const teamId = editedId ?? newTeamId;
  // An import saves its player at once, and with it a new date.
  const [savedAt, setSavedAt] = React.useState(team?.updatedAt);

  // Saving updates the team before this closes, which must not bring the draft back.
  const isSaved = React.useRef(false);
  const isChanged = draftText(state) !== draftText(savedState) || Boolean(state.playerAdded);
  React.useEffect(() => {
    if (isSaved.current) return;
    // Looks at the content, so that opening a team, or undoing a change, keeps nothing.
    if (isChanged) keepDraft(editedId, { teamId, savedAt, part, state }, { onDevice });
    else forgetDraft(editedId, teamId, { onDevice });
  }, [state, isChanged, editedId, teamId, savedAt, part, onDevice]);

  const startOver = () => {
    dispatch({ type: "RESET", state: savedState });
    setKept(null);
  };

  return {
    teamId,
    state,
    savedState,
    dispatch,
    undo,
    redo,
    /** What undo and redo would do now, if anything. */
    lastStep: history.past.at(-1),
    nextStep: history.future.at(-1),
    isChanged,
    /** Work from before a reload was brought back, and nothing was changed since. */
    wasKept: kept?.state === state,
    /** Changes that weren't saved don't fit the team any more, because it was saved again since. */
    lostChanges,
    startOver,
    setSavedAt,
    isSaved,
    forget: () => forgetDraft(editedId, teamId, { onDevice }),
  };
};
