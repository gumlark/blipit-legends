import * as React from "react";

import {
  type BroadcastSettings,
  PACING_OPTIONS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { RadioOption, RadioRow } from "@shared/components/Choices/styles";

import { FieldGroup, SectionLabel, SeedHint } from "../../styles";

/** What each speed shows, in the same words as Help. */
const SHOWS: Record<BroadcastSettings["pacing"], string> = {
  realistic: "Like a real game, with walks to the plate and breaks.",
  brisk: "Every play in full, with short waits in between.",
  fast: "Quicker plays and hardly any waiting.",
  instant: "Results only. No plays shown, and quiet announcers.",
};

/** The game's own speed setting, so what is chosen here also stands in the game and next time. */
const GameSpeedField: React.FunctionComponent = () => {
  const [{ pacing }, update] = useBroadcastSettings();
  return (
    <FieldGroup role="radiogroup" aria-labelledby="game-speed-label">
      <SectionLabel id="game-speed-label">Speed</SectionLabel>
      <RadioRow>
        {PACING_OPTIONS.map(({ value, label }) => (
          <RadioOption key={value}>
            <input
              type="radio"
              name="game-speed"
              value={value}
              checked={pacing === value}
              onChange={() => update({ pacing: value })}
            />
            {label}
          </RadioOption>
        ))}
      </RadioRow>
      <SeedHint aria-live="polite" data-testid="speed-hint">
        {SHOWS[pacing]}
      </SeedHint>
    </FieldGroup>
  );
};

export default GameSpeedField;
