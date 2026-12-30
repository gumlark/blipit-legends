import * as React from "react";

import {
  type ManagedTeam,
  ownTeamIds,
  type WizardAction,
  type WizardState,
} from "@feat/leagues/wizard/wizardReducer";
import { ManagedTeamSelect } from "@gumlark/blipit-components/game/Wizard/Page";

import { useSeasonTeamNames } from "./useSeasonTeamNames";

interface Props {
  disabled?: boolean;
  state: WizardState;
  dispatch: React.Dispatch<WizardAction>;
  ownTeams: Array<{ id: string; name: string }>;
}

// Use stable IDs for owned teams, and a place in the recipe for generated teams. Display
// names can change after the duplicate-name check returns.
const optionValue = (team: ManagedTeam) => {
  switch (team.kind) {
    case "own":
      return "own:" + team.teamId;
    case "generated":
      return "generated:" + team.index;
    case "nobody":
      return "nobody";
  }
};

/** Every team of the new season, to choose the one to manage, or none. */
const ManagedTeamPicker: React.FunctionComponent<Props> = ({
  state,
  dispatch,
  ownTeams,
  disabled,
}) => {
  const names = useSeasonTeamNames(state, ownTeams);
  const ownIds = ownTeamIds(state);

  const options = names.map((label, place) => {
    const index = place - ownIds.length;
    const team: ManagedTeam =
      index < 0 ? { kind: "own", teamId: ownIds[place] } : { kind: "generated", index };
    return { value: optionValue(team), label, team };
  });
  const nobody: ManagedTeam = { kind: "nobody" };
  const choices = [
    ...options,
    { value: optionValue(nobody), label: "Nobody, just watch", team: nobody },
  ];
  return (
    <ManagedTeamSelect
      testId="managed-team-options"
      label="Which team will you manage?"
      disabled={disabled}
      required
      value={state.managedTeam ? optionValue(state.managedTeam) : ""}
      options={choices}
      onChange={(value) => {
        const choice = choices.find((option) => option.value === value);
        if (choice) dispatch({ type: "SET_MANAGED_TEAM", managedTeam: choice.team });
      }}
      hint={
        state.managedTeam?.kind === "nobody"
          ? "You can still pick a team on the season page later."
          : undefined
      }
    />
  );
};

export default ManagedTeamPicker;
