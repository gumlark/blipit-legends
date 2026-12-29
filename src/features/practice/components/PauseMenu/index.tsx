import * as React from "react";

import Icon from "@shared/components/Icon";

import type { TeamWithRoster } from "@storage/types";

import {
  type BattingSettings,
  type ButtonSide,
  useButtonSide,
} from "../../hooks/usePracticeSettings";
import { type Height, HEIGHTS } from "../../utils/words";
import { Choice, Heights, Paused, Tool } from "../BattingStage/styles";
import LevelPicker from "../LevelPicker";
import PitcherPicker from "../PitcherPicker";
import { Keys, Panel, Switches } from "./styles";

const SWITCHES = [
  { key: "timing", label: "Timing help" },
  { key: "box", label: "Strike zone box" },
  { key: "swipe", label: "Show my swipe" },
  { key: "keys", label: "Keys on screen" },
] as const;
const SIDES: readonly { value: ButtonSide; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];

interface Props {
  team: TeamWithRoster;
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  hasKeyboard: boolean;
  /** Not when the header's menu paused it: that closes when the focus goes elsewhere. */
  takesFocus: boolean;
  height: Height;
  onHeight: (height: Height) => void;
  onResume: () => void;
  onLeave: () => void;
}

const PauseMenu: React.FunctionComponent<Props> = (props) => {
  const { team, settings, update, hasKeyboard, takesFocus, height, onHeight, onResume, onLeave } =
    props;
  const switches = SWITCHES.filter(({ key }) => hasKeyboard || key !== "keys");
  const [side, setSide] = useButtonSide();
  return (
    <Paused data-tool>
      Paused
      <Tool type="button" autoFocus={takesFocus} onClick={onResume}>
        <Icon name="play" size={20} /> Go on
      </Tool>
      <Panel>
        <section>
          <LevelPicker settings={settings} update={update}>
            <PitcherPicker
              team={team}
              value={settings.throws}
              onChange={(throws) => update({ throws })}
            />
          </LevelPicker>
        </section>
        <section>
          <small>Swing button</small>
          <Heights role="group" aria-label="Swing button">
            {SIDES.map(({ value, label }) => (
              <Choice
                key={value}
                type="button"
                aria-pressed={value === side}
                onClick={() => setSide(value)}
              >
                {label}
              </Choice>
            ))}
          </Heights>
          <small>Every swing without a flick</small>
          <Heights role="group" aria-label="Every swing without a flick">
            {HEIGHTS.map(({ value, label }) => (
              <Choice
                key={value}
                type="button"
                aria-pressed={value === height}
                onClick={() => onHeight(value)}
              >
                {label}
              </Choice>
            ))}
          </Heights>
        </section>
      </Panel>
      <Switches role="group" aria-label="What is shown">
        {switches.map(({ key, label }) => (
          <Tool
            key={key}
            type="button"
            role="switch"
            aria-checked={settings[key]}
            onClick={() => update({ [key]: !settings[key] })}
          >
            {label}: {settings[key] ? "on" : "off"}
          </Tool>
        ))}
      </Switches>
      {hasKeyboard && (
        <Keys>
          <dt>Space</dt>
          <dd>Swing, or the next pitch after a hit</dd>
          <dt>Hold ↑ or ↓</dt>
          <dd>Lift the ball, or keep it low</dd>
          <dt>P</dt>
          <dd>Pause and go on</dd>
        </Keys>
      )}
      <Tool type="button" onClick={onLeave}>
        Choose another player
      </Tool>
    </Paused>
  );
};

export default PauseMenu;
