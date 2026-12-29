import * as React from "react";

import Icon from "@shared/components/Icon";

import type { TeamWithRoster } from "@storage/types";

import {
  type BattingSettings,
  type ButtonSide,
  useButtonSide,
} from "../../hooks/usePracticeSettings";
import { HEIGHTS } from "../../utils/words";
import { Choice, Heights, Paused, Tool } from "../BattingStage/styles";
import LevelPicker from "../LevelPicker";
import PitcherPicker from "../PitcherPicker";
import PictureAndSound from "./PictureAndSound";
import { Aim, Aims, Keys, Panel, Switches, Ways } from "./styles";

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
const WAYS = [
  { flicks: true, label: "Flick" },
  { flicks: false, label: "Tap" },
] as const;

interface Props {
  /** The picture and sound settings of the 3D game. */
  shared: Omit<React.ComponentProps<typeof PictureAndSound>, "onBack">;
  team: TeamWithRoster;
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  hasKeyboard: boolean;
  /** Not when the header's menu paused it: that closes when the focus goes elsewhere. */
  takesFocus: boolean;
  onResume: () => void;
  onLeave: () => void;
}

const PauseMenu: React.FunctionComponent<Props> = (props) => {
  const { shared, team, settings, update, hasKeyboard, takesFocus, onResume, onLeave } = props;
  const isShown = { timing: true, box: true, swipe: settings.flicks, keys: hasKeyboard };
  const switches = SWITCHES.filter(({ key }) => isShown[key]);
  const [side, setSide] = useButtonSide();
  const [isShared, setIsShared] = React.useState(false);
  // The button that opened the page takes the focus back.
  const wasShared = React.useRef(false);
  if (isShared) {
    wasShared.current = true;
    return <PictureAndSound {...shared} onBack={() => setIsShared(false)} />;
  }
  return (
    <Paused data-tool>
      Paused
      <Tool type="button" autoFocus={takesFocus && !wasShared.current} onClick={onResume}>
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
          <small>How you swing</small>
          <Ways role="group" aria-label="How you swing">
            {WAYS.map(({ flicks, label }) => (
              <Choice
                key={label}
                type="button"
                aria-pressed={flicks === settings.flicks}
                onClick={() => update({ flicks })}
              >
                {label}
              </Choice>
            ))}
          </Ways>
          {settings.flicks ? (
            <small>
              Flick up as you swing for fly balls, or down for grounders. A plain tap swings
              straight.
            </small>
          ) : (
            <Aims role="group" aria-label="Every tap swings">
              {HEIGHTS.map(({ value, label, gives }) => (
                <Aim
                  key={value}
                  type="button"
                  aria-pressed={value === settings.height}
                  onClick={() => update({ height: value })}
                >
                  {label}
                  <span>{gives}</span>
                </Aim>
              ))}
            </Aims>
          )}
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
          <dd>Swing up or down</dd>
          <dt>P</dt>
          <dd>Pause and go on</dd>
        </Keys>
      )}
      <Tool type="button" autoFocus={wasShared.current} onClick={() => setIsShared(true)}>
        <Icon name="settings" size={20} /> Picture and sound
      </Tool>
      <Tool type="button" onClick={onLeave}>
        Choose another player
      </Tool>
    </Paused>
  );
};

export default PauseMenu;
