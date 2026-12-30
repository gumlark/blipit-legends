import * as React from "react";

import { useGameContext } from "@feat/gameplay/context/index";
import { readingText } from "@feat/gameplay/context/pitchLocation";
import styled from "styled-components";

import { teamLooks } from "../renderer/scene/teamLooks";
import { useSavedLooks } from "./BroadcastGate/useSavedLooks";
import { STAGE_CONTAINER } from "./containerQueries";
import Scorebug from "./Scorebug";
import { scorebugView } from "./scorebugView";
import type { FullscreenState } from "./useFullscreen";
import ViewActions from "./ViewActions";

export { useFullscreen } from "./useFullscreen";
export const FieldScreen = React.createContext<FullscreenState | null>(null);

// Give the compact graphic the same container queries it has over a short TV picture.
const Corner = styled.div`
  container: ${STAGE_CONTAINER} / size;
  width: min(100%, 172px);
  height: 78px;
  &:has(button[aria-expanded="true"]) {
    height: 142px;
  }
  text-align: left;
  [data-testid="broadcast-scorebug"] {
    box-sizing: border-box;
  }
`;

/** The context already holds back the next play, log, ruling and count. */
export function FieldScore() {
  const game = useGameContext();
  const looks = useSavedLooks(game.teams);
  const last = game.atBatPitches?.at(-1)?.reading;
  return (
    <Corner>
      <Scorebug
        view={scorebugView(game)}
        teams={teamLooks(game, looks ?? {})}
        teamNames={game.teamLabels}
        pitch={last && !game.gameOver ? readingText(last) : null}
      />
    </Corner>
  );
}

const Tools = styled.div`
  position: absolute;
  inset: 0;
  container: ${STAGE_CONTAINER} / size;
  pointer-events: none;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing.xs};
  padding: ${({ theme }) => theme.spacing.sm};
  [data-testid="broadcast-view-actions"] {
    order: 1;
  }
  > :nth-child(2) {
    margin-right: auto;
  }
`;

export function FieldActions({ scoreInPanel }: { scoreInPanel: boolean }) {
  const screen = React.useContext(FieldScreen);
  if (!screen) return null;
  return (
    <Tools>
      <ViewActions
        fullscreen={{ active: screen.active, onToggle: screen.toggle }}
        panelOpen={false}
        floating={null}
        onField
      />
      {screen.active && !scoreInPanel && <FieldScore />}
    </Tools>
  );
}
