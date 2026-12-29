import type { PregameBoard } from "@blipit/scene3d/timeline/types";
import { describeConditions, weatherParts } from "@feat/gameplay/context/ballInPlay";
import type { State } from "@feat/gameplay/context/index";
import { generateRoster } from "@shared/utils/roster";

import { playerName } from "../gameFacts";
import { lineupNames, positionOf } from "./breakGraphics";
import type { CareerBook } from "./careerBook";
import type { BoardPlayer, BroadcastGraphic } from "./graphic";

const starter = (state: State, team: 0 | 1, careers: CareerBook): BoardPlayer => {
  const id = state.rosterPitchers[team]?.[state.activePitcherIdx[team]] ?? null;
  const name = id ? playerName(state, team, id) : generateRoster(state.teams[team]).pitcher.name;
  return {
    lead: state.teamLabels[team],
    name,
    note: (id && careers.pitchers[id]) || null,
  };
};

/** What the line score says, short enough for one line on a phone. */
const weatherFacts = ({ weather }: State): string[] => {
  if (!weather) return [];
  const { degrees, wind, damp } = weatherParts(weather);
  // There is no room for every word of a windy day on a damp field.
  return damp
    ? [`${degrees}°`, wind.replace(/ blowing (?=out|across)/, " "), "damp field"]
    : [`${degrees}°`, wind];
};

const lineupGraphic = (
  state: State,
  { team, page }: { team: 0 | 1; page: number },
): BroadcastGraphic => ({
  id: `${state.gameInstanceId ?? ""}-lineup-${team}`,
  kind: "lineup",
  team,
  title: "Lineup",
  detail: null,
  people: [],
  board: {
    type: "lineup",
    reading: page,
    players: lineupNames(state, team).map((name, slot) => ({
      lead: `${slot + 1}`,
      name,
      note: positionOf(state, team, slot) || null,
    })),
  },
  hold: Infinity,
  weight: 0,
});

const umpireGraphic = (state: State): BroadcastGraphic => ({
  id: `${state.gameInstanceId ?? ""}-umpire`,
  kind: "umpire",
  team: null,
  title: state.umpires?.plate.name ?? "",
  detail: "Plate umpire",
  people: [],
  hold: Infinity,
  weight: 0,
});

/** The introductions before the first pitch. The pregame turns them over, not a clock of their own. */
export const pregameGraphic = (
  state: State,
  { board, careers }: { board: PregameBoard; careers: CareerBook },
): BroadcastGraphic => {
  if (board.kind === "lineup") return lineupGraphic(state, board);
  if (board.kind === "umpire") return umpireGraphic(state);
  const conditions = state.weather && describeConditions(state.weather, state.timeOfDay);
  const matchup = `${state.teamLabels[0]} at ${state.teamLabels[1]}`;
  return {
    id: `${state.gameInstanceId ?? ""}-title`,
    kind: "title",
    team: null,
    title: matchup,
    detail: [`${matchup}.`, conditions, "Starting pitchers"].filter(Boolean).join(" "),
    people: [],
    board: {
      type: "teams",
      teams: [starter(state, 0, careers), starter(state, 1, careers)],
      weather: weatherFacts(state),
    },
    hold: Infinity,
    weight: 2,
  };
};
