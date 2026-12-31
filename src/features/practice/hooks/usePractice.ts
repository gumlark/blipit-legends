import * as React from "react";

import { useSavedLooks } from "@blipit/broadcast/components/BroadcastGate/useSavedLooks";
import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { appLog } from "@shared/utils/logger";
import { generateFreshSeed } from "@shared/utils/rng";

import { looksOfBoth, stateFor } from "../utils/matchup";
import { type Hitter, pitchersOf } from "../utils/picks";
import type { Throws } from "./usePracticeSettings";

/**
 * Who throws, one after another, and round again. Each is worked out when their turn comes. The hand
 * can change from one pitch to the next.
 */
export type PracticeGames = (turn: number, throws: Throws) => PracticeGame;

type Loaded = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; games: PracticeGames };

/** The hitter and the team's pitchers on a field of their own. Nothing of it is saved. */
export const usePractice = ({
  team,
  batterId,
}: Hitter): { loaded: Loaded; looks: SavedLooks | null } => {
  const [loaded, setLoaded] = React.useState<Loaded>({ phase: "loading" });
  React.useEffect(() => {
    let wanted = true;
    setLoaded({ phase: "loading" });
    loadGamePhysics()
      .then((physics) => {
        const seed = generateFreshSeed();
        const known = new Map<string, PracticeGame>();
        const games = (turn: number, throws: Throws): PracticeGame => {
          const pitchers = pitchersOf(team, throws);
          const pitcherId = pitchers[turn % pitchers.length]!.id;
          const game =
            known.get(pitcherId) ??
            practiceGame(stateFor({ team, batterId, pitcherId }), seed, physics);
          known.set(pitcherId, game);
          return game;
        };
        games(0, "R");
        if (wanted) setLoaded({ phase: "ready", games });
      })
      .catch((error: unknown) => {
        appLog.warn("[practice] Could not start:", error);
        if (wanted) setLoaded({ phase: "failed" });
      });
    return () => {
      wanted = false;
    };
  }, [team, batterId]);
  const saved = useSavedLooks([team.id, team.id]);
  const looks = React.useMemo(() => saved && looksOfBoth(saved, team), [saved, team]);
  return { loaded, looks };
};
