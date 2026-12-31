import * as React from "react";

import { SegmentField, SwitchField } from "@blipit/broadcast/components/panel/fields";
import { Keys, Note } from "@blipit/broadcast/components/panel/styles";

import {
  type BattingSettings,
  type ButtonSide,
  useButtonSide,
} from "../../hooks/usePracticeSettings";

const SIDES: readonly { value: ButtonSide; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];
const KEYS = [
  ["Space", "Swing, or the next pitch after a hit"],
  ["Hold ↑ or ↓", "Swing up or down"],
  ["B, R or H", "Before the pitch: bunt, protect or power"],
  ["M", "Other pitches"],
  ["L", "Change the level"],
  ["P", "Pause and go on"],
] as const;

interface Props {
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  hasKeyboard: boolean;
}

/** What is drawn over the picture to help the batter, and the buttons and keys to swing with. */
const BattingHelp: React.FunctionComponent<Props> = ({ settings, update, hasKeyboard }) => {
  const [side, setSide] = useButtonSide();
  return (
    <>
      <p>
        Before the pitch, draw anywhere on the picture: a flat line to bunt, a V to protect, an
        upside-down V to swing for power.
      </p>
      <SwitchField
        label="Timing help"
        checked={settings.timing}
        onChange={(timing) => update({ timing })}
      />
      <SwitchField
        label="Strike zone box"
        checked={settings.box}
        onChange={(box) => update({ box })}
      />
      <SwitchField
        label="Swing meters"
        checked={settings.meters}
        onChange={(meters) => update({ meters })}
      />
      <Note>After a swing, they show when and where the bat met the ball.</Note>
      {settings.flicks && (
        <SwitchField
          label="Show my swipe"
          checked={settings.swipe}
          onChange={(swipe) => update({ swipe })}
        />
      )}
      {settings.flicks && !hasKeyboard && (
        <SwitchField
          label="Flick hint on screen"
          checked={settings.keys}
          onChange={(keys) => update({ keys })}
        />
      )}
      <Note as="h3">Swing button</Note>
      <SegmentField label="Swing button" value={side} options={SIDES} onChange={setSide} />
      {hasKeyboard && (
        <>
          <SwitchField
            label="Keys on screen"
            checked={settings.keys}
            onChange={(keys) => update({ keys })}
          />
          <Keys>
            {KEYS.map(([key, action]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{action}</dd>
              </div>
            ))}
          </Keys>
        </>
      )}
    </>
  );
};

export default BattingHelp;
