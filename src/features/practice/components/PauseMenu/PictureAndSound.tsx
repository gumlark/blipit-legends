import * as React from "react";

import type { PictureControls } from "@blipit/broadcast/components/props";
import QualityField from "@blipit/broadcast/components/QualityField";
import { type BroadcastSettings } from "@blipit/broadcast/components/settings";
import { ChannelField, MotionField, SoundField } from "@blipit/broadcast/components/settingsFields";
import Icon from "@shared/components/Icon";

import { Paused, Tool } from "../BattingStage/styles";
import { SettingsBox } from "./styles";

interface Props {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  picture: Pick<PictureControls, "autoLevel" | "size">;
  /** Another quality needs another picture. */
  isLoading: boolean;
  onBack: () => void;
}

/** The settings that practice shares with the 3D game. A change counts for both. */
const PictureAndSound: React.FunctionComponent<Props> = ({
  settings,
  onChange,
  picture,
  isLoading,
  onBack,
}) => {
  const shared = { settings, onChange };
  return (
    <Paused data-tool role="group" aria-label="Picture and sound" data-testid="practice-settings">
      Picture and sound
      <Tool type="button" autoFocus onClick={onBack}>
        <Icon name="back" size={20} /> Back
      </Tool>
      <SettingsBox>
        <QualityField {...shared} picture={picture} />
        <MotionField {...shared} />
        <SoundField {...shared} />
        <ChannelField {...shared} channel="effects" label="Field sounds" />
        <ChannelField {...shared} channel="crowd" label="Crowd" />
      </SettingsBox>
      <small role="status">{isLoading ? "The new picture is loading…" : ""}</small>
      <small>These count for 3D games too.</small>
    </Paused>
  );
};

export default PictureAndSound;
