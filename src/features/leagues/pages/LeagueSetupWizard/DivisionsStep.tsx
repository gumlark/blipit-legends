import * as React from "react";

import { DIVISION_NAME_MAX_LENGTH } from "@blipit/league";
import { plannedDivisions } from "@feat/leagues/wizard/seasonTeams";
import type { WizardAction, WizardState } from "@feat/leagues/wizard/wizardReducer";
import { Divisions } from "@gumlark/blipit-components/game/Wizard/Divisions";

import { useSeasonTeamNames } from "./useSeasonTeamNames";
interface Props {
  state: WizardState;
  dispatch: React.Dispatch<WizardAction>;
  ownTeams: Array<{ id: string; name: string }>;
  errors: string[];
}

/** Who plays in which division, and what the leagues and divisions are called. */
const DivisionsStep: React.FunctionComponent<Props> = ({ state, dispatch, ownTeams, errors }) => {
  const teamNames = useSeasonTeamNames(state, ownTeams);
  const { leagues, divisions } = plannedDivisions(state);

  return (
    <Divisions
      teamNames={teamNames}
      leagues={leagues}
      divisions={divisions}
      errors={errors}
      names={state.divisionSetup.names}
      maxLength={DIVISION_NAME_MAX_LENGTH}
      onRename={(id, name) => dispatch({ type: "SET_DIVISION_NAME", id, name })}
      onSwap={(a, b) => dispatch({ type: "SWAP_TEAMS", places: [a, b] })}
      onDraw={() => dispatch({ type: "REDRAW_DIVISIONS" })}
    />
  );
};
export default DivisionsStep;
