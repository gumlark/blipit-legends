import type { ThrownPitch } from "@blipit/scene3d/renderer/zone/thrownPitch";
import { thrownPitch } from "@blipit/scene3d/renderer/zone/thrownPitch";
import type { PitchEvent, PlayEvent, RecordedPitch } from "@feat/gameplay/context/playEvents";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { closeLookOf } from "../../closePitch/closeLook";
import { filmWhere } from "../../regressions/games.testHelper";
import type { PlayScript } from "../../timeline/playScript";

export interface Filmed {
  script: PlayScript;
  pitch: ThrownPitch;
  recorded: RecordedPitch;
  /** The announcers have something to say about it. */
  close: boolean;
}

/** Every play of an engine session. Half the hitters may be lefties. */
export const playPitches = async (
  seed: number,
  { lefties = false }: { lefties?: boolean } = {},
): Promise<PlayEvent[]> => {
  const teams = makeEngineTeams();
  if (lefties)
    for (const side of teams.playerOverrides)
      Object.values(side).forEach((player, i) => {
        if (i % 2) player.handedness = "L";
      });
  const game = startEngineGame(seed, teams);
  const events: PlayEvent[] = [];
  game.playOut(() => {
    const last = events.at(-1)?.seq ?? 0;
    events.push(...game.events().filter(({ seq }) => seq > last));
  });
  await takeTurn();
  return events;
};

/** The pitches a test is about, if they got to the plate. */
export const filmPitches = (
  events: PlayEvent[],
  wanted: (event: PitchEvent) => boolean,
): Filmed[] =>
  filmWhere(events, (event) => event.kind === "pitch" && !!event.recorded && wanted(event)).flatMap(
    (script) => {
      const { event } = script;
      const pitch = thrownPitch(script);
      if (event.kind !== "pitch" || !event.recorded || !pitch) return [];
      return [{ script, pitch, recorded: event.recorded, close: closeLookOf(event) !== null }];
    },
  );
