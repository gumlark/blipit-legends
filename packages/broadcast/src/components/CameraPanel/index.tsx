import * as React from "react";

import type { BroadcastSettings, TVView } from "../settings";
import { CAMERA_OPTIONS, chooseWatching } from "../settings";
import { Check } from "../SettingsPanel/styles";
import { QuietButton } from "../shared.styles";
import { Note } from "../VoicePackSection/styles";
import { Camera, Cameras, Way, Ways } from "./styles";

/** Radio is not among them: the switch above the picture is the only way to it. */
const WAYS: { value: TVView; label: string }[] = [
  { value: "tv", label: "TV cameras" },
  { value: "seat", label: "A seat" },
  { value: "eyes", label: "A player" },
];

const IN_PARK = {
  seat: { note: "Look around from a seat in the park.", again: "Choose another seat" },
  eyes: { note: "Follow the play through their eyes.", again: "Choose another player or umpire" },
} as const;

type Props = {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  /** On to which seat, or whose eyes. */
  onPick: (where: "seat" | "eyes") => void;
};

/** Where the picture is taken from. Buttons, so that arrow keys never change a running game. */
const CameraPanel: React.FunctionComponent<Props> = ({ settings, onChange, onPick }) => {
  const { watching, camera } = settings;
  const choose = (way: TVView) => {
    onChange(chooseWatching(settings, way));
    if (way !== "tv") onPick(way);
  };
  const inPark = watching === "seat" || watching === "eyes" ? watching : null;
  return (
    <div data-testid="broadcast-cameras">
      <Ways role="group" aria-label="Watch from">
        {WAYS.map(({ value, label }) => (
          <Way
            key={value}
            type="button"
            aria-pressed={watching === value}
            onClick={() => choose(value)}
          >
            {label}
          </Way>
        ))}
      </Ways>
      {inPark ? (
        <>
          <Note>{IN_PARK[inPark].note}</Note>
          <QuietButton type="button" onClick={() => onPick(inPark)}>
            {IN_PARK[inPark].again}
          </QuietButton>
        </>
      ) : (
        <>
          <Cameras role="group" aria-label="Camera">
            {CAMERA_OPTIONS.map(({ value, label }) => (
              <Camera
                key={value}
                type="button"
                aria-pressed={camera === value}
                onClick={() => onChange({ camera: value })}
              >
                {label}
              </Camera>
            ))}
          </Cameras>
          <Check>
            Show replays automatically
            <input
              type="checkbox"
              checked={settings.replays}
              onChange={(e) => onChange({ replays: e.target.checked })}
            />
          </Check>
        </>
      )}
    </div>
  );
};

export default CameraPanel;
