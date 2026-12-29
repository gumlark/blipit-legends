import * as React from "react";

import { ChoiceField, SegmentField, SwitchField } from "../panel/fields";
import { Note } from "../panel/styles";
import type { BroadcastSettings, Watching } from "../settings";
import { CAMERA_OPTIONS, chooseWatching } from "../settings";
import { QuietButton } from "../shared.styles";

/** Radio is not among them: the switch above the picture is the only way to it. */
const WAYS: { value: Watching; label: string }[] = [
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
  const choose = (way: Watching) => {
    onChange(chooseWatching(settings, way));
    if (way === "seat" || way === "eyes") onPick(way);
  };
  const inPark = watching === "seat" || watching === "eyes" ? watching : null;
  return (
    <div data-testid="broadcast-cameras">
      <SegmentField label="Watch from" value={watching} options={WAYS} onChange={choose} />
      {inPark ? (
        <>
          <Note>{IN_PARK[inPark].note}</Note>
          <QuietButton type="button" onClick={() => onPick(inPark)}>
            {IN_PARK[inPark].again}
          </QuietButton>
        </>
      ) : (
        <>
          <ChoiceField
            label="Camera"
            value={camera}
            options={CAMERA_OPTIONS}
            onChange={(chosen) => onChange({ camera: chosen })}
          />
          <SwitchField
            label="Show replays automatically"
            checked={settings.replays}
            onChange={(replays) => onChange({ replays })}
          />
        </>
      )}
    </div>
  );
};

export default CameraPanel;
