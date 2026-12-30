import * as React from "react";

import { WHATS_NEW } from "@feat/help/helpAddress";
import {
  default as Notice,
  updateInWords as describe,
} from "@gumlark/blipit-components/game/UpdateBanner/index";
import type { GameMoment } from "@shared/utils/gameMoment";
import { newsIn, type Release } from "@shared/utils/release";

import { Pressed } from "./styles";

interface Props {
  release: Release | null;
  /** What is going on in a game on screen, to say what an update does to it. */
  moment?: GameMoment | null;
  /** What became of "Update now", once it was pressed. */
  step?: keyof typeof STEPS | null;
  /** The game on screen could not be saved, so it wasn't updated. */
  hasSaveFailed?: boolean;
  /** The player opened it, so the keyboard goes along. */
  takesFocus?: boolean;
  onLater: () => void;
  onUpdate: () => void;
}

export const STEPS = {
  updating: "Updating… This can take a few seconds.",
  failed: "The new version couldn't start. Check your connection, then try again.",
};
const SAME_PITCH = "Your game is saved first and goes on from the same pitch.";
const IN_GAME: Partial<Record<GameMoment, string>> = {
  play: SAME_PITCH,
  break: SAME_PITCH,
  over: "Your game is finished and saved.",
};

export const updateInWords = (release: Release | null) => describe(newsIn(release));
export default function UpdateBanner({ release, moment, step, ...props }: Props) {
  const isUpdating = step === "updating";
  return (
    <Pressed aria-busy={isUpdating}>
      <Notice
        news={newsIn(release)}
        changesUrl={WHATS_NEW}
        note={step ? STEPS[step] : moment ? IN_GAME[moment] : undefined}
        {...props}
        onUpdate={() => !isUpdating && props.onUpdate()}
      />
    </Pressed>
  );
}
