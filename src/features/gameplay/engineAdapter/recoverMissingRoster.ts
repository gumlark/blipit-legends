import {
  customTeamToBenchRoster,
  customTeamToHandednessMap,
  customTeamToLineupOrder,
  customTeamToPitcherRoster,
  customTeamToPlayerOverrides,
  validateCustomTeamForGame,
} from "@feat/customTeams/adapters/customTeamAdapter";
import { populateRoster } from "@feat/customTeams/storage/customTeamRosterPersistence";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { backfillRestoredState } from "@feat/gameplay/context/initialState";
import { buildResolvedMods } from "@feat/gameplay/context/resolvePlayerMods";
import { canCarryOver } from "@feat/gameplay/utils/canCarryOver";

import type { BallgameDb } from "@storage/db";
import type { TeamRecord } from "@storage/types";

import { SIDES } from "./teams";

/**
 * Some early exhibition saves stored only the team IDs. On explicit load, recover
 * missing sections from those exact clubs. Never guess a team from its label,
 * change a saved batting order, or let a background pass adopt a later roster.
 */
export async function recoverMissingRoster(
  db: BallgameDb,
  state: State,
  teams: TeamRecord[],
): Promise<State> {
  if (canCarryOver(state)) return state;
  const view = backfillRestoredState(structuredClone(state));
  for (const side of SIDES) {
    const needsLineup = view.lineupOrder[side].length === 0;
    const needsPitchers = view.rosterPitchers[side].length === 0;
    if (!needsLineup && !needsPitchers) continue;
    const record = teams.find((team) => team.id === view.teams[side]);
    if (!record) return state;
    const team = await populateRoster(db, record);
    if (
      validateCustomTeamForGame(team) ||
      team.roster.pitchers.some((player) => !player.id || !player.pitching) ||
      team.roster.lineup.some((player) => !player.id || !player.batting)
    )
      return state;
    if (needsLineup) {
      const lineup = customTeamToLineupOrder(team);
      if (
        lineup.length !== 9 ||
        new Set(lineup).size !== 9 ||
        lineup.some((id) => !id || view.substitutedOut[side].includes(id))
      )
        return state;
      view.lineupOrder[side] = lineup;
      if (!state.rosterBench?.[side]) view.rosterBench[side] = customTeamToBenchRoster(team);
    }
    if (needsPitchers) {
      const pitchers = customTeamToPitcherRoster(team);
      const last = view.pitcherGameLog[side].at(-1)?.pitcherId;
      const current = last ? pitchers.indexOf(last) : view.activePitcherIdx[side];
      if (!pitchers[current] || new Set(pitchers).size !== pitchers.length) return state;
      view.rosterPitchers[side] = pitchers;
      view.activePitcherIdx[side] = current;
    }
    view.playerOverrides[side] = {
      ...customTeamToPlayerOverrides(team, { legacyMeasurements: true }),
      ...view.playerOverrides[side],
    };
    view.handednessByTeam[side] = {
      ...customTeamToHandednessMap(team),
      ...view.handednessByTeam[side],
    };
    view.resolvedMods[side] = {
      ...buildResolvedMods(view.playerOverrides[side]),
      ...view.resolvedMods[side],
    };
  }
  return view;
}
