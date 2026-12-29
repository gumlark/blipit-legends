import * as React from "react";

import type { EyesChoice } from "@blipit/scene3d/renderer/eyes/roles";
import type { State } from "@feat/gameplay/context/index";

import EyesPicker from "../EyesPicker";
import { ChoiceField, SegmentField, SwitchField } from "../panel/fields";
import SeatPicker from "../SeatPicker";
import type { BroadcastSettings, Watching } from "../settings";
import { CAMERA_OPTIONS, chooseWatching } from "../settings";
import { Ways } from "./styles";

/** Radio is not among them: the switch above the picture is the only way to it. */
const WAYS: { value: Watching; label: string }[] = [
  { value: "tv", label: "TV cameras" },
  { value: "seat", label: "A seat" },
  { value: "eyes", label: "A player" },
];

type Props = {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  state: State;
  /** Whose eyes these are now, after any substitution. */
  eyes: EyesChoice | null;
};

/**
 * Where the picture is taken from. The three ways stay on top, and what each has to choose stands
 * below them. Buttons, so that arrow keys never change a running game.
 */
const CameraPanel: React.FunctionComponent<Props> = ({ settings, onChange, state, eyes }) => {
  const { watching, camera } = settings;
  return (
    <div data-testid="broadcast-cameras">
      <Ways>
        <SegmentField
          label="Watch from"
          value={watching}
          options={WAYS}
          onChange={(way) => onChange(chooseWatching(settings, way))}
        />
      </Ways>
      {watching === "seat" && (
        <SeatPicker seat={settings.seat} onChoose={(seat) => onChange({ seat })} />
      )}
      {watching === "eyes" && (
        <EyesPicker state={state} eyes={eyes} onChoose={(chosen) => onChange({ eyes: chosen })} />
      )}
      {watching === "tv" && (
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
