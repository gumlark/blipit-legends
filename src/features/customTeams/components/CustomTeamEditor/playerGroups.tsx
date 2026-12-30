import type { PlayerGroup } from "@shared/components/PlayerStage/PlayerList";

import type { PlayerLook } from "@storage/types";

import type { EditorPlayer, EditorState } from "./editorState";
import { positionName } from "./playerConstants";
import PlayerPicture from "./PlayerPicture";

const LISTS = [
  { section: "lineup", title: "Lineup" },
  { section: "bench", title: "Bench" },
  { section: "pitchers", title: "Pitchers" },
] as const;

/** Everybody on the team, to choose whose page is open. */
export const playerGroups = (
  teamId: string,
  state: Pick<EditorState, "lineup" | "bench" | "pitchers">,
  savedNumbers: ReadonlyMap<string, number>,
  looks: ReadonlyMap<string, PlayerLook>,
): PlayerGroup[] =>
  LISTS.map(({ section, title }) => ({
    title,
    people: state[section].map(({ id, name, position, jerseyNumber }: EditorPlayer) => {
      const number = jerseyNumber ?? savedNumbers.get(id);
      const face = looks.get(id)?.face;
      return {
        id,
        name: name.trim() || "New player",
        detail: positionName(position) || "No position",
        aside: number === undefined ? [] : [`#${number}`],
        face: face && <PlayerPicture person={`${teamId}:${id}`} face={face} />,
      };
    }),
  }));
