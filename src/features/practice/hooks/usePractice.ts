import * as React from "react";

import { useSavedLooks } from "@blipit/broadcast/components/BroadcastGate/useSavedLooks";
import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { appLog } from "@shared/utils/logger";
import { generateFreshSeed } from "@shared/utils/rng";

import { looksOfBoth, type Matchup, stateFor } from "../utils/matchup";

type Loaded = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; game: PracticeGame };

/** The two players on a field of their own. Nothing of it is saved. */
export const usePractice = ({
  batting,
  batterId,
  pitching,
  pitcherId,
}: Matchup): { loaded: Loaded; looks: SavedLooks | null } => {
  const [loaded, setLoaded] = React.useState<Loaded>({ phase: "loading" });
  React.useEffect(() => {
    let wanted = true;
    setLoaded({ phase: "loading" });
    loadGamePhysics()
      .then((physics) => {
        const teams = stateFor({ batting, batterId, pitching, pitcherId });
        const game = practiceGame(teams, generateFreshSeed(), physics);
        if (wanted) setLoaded({ phase: "ready", game });
      })
      .catch((error: unknown) => {
        appLog.warn("[practice] Could not start:", error);
        if (wanted) setLoaded({ phase: "failed" });
      });
    return () => {
      wanted = false;
    };
  }, [batting, batterId, pitching, pitcherId]);
  const saved = useSavedLooks([batting.id, pitching.id]);
  const looks = React.useMemo(() => saved && looksOfBoth(saved), [saved]);
  return { loaded, looks };
};
