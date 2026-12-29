import * as React from "react";

import { Note } from "@blipit/broadcast/components/panel/styles";
import type { PictureControls } from "@blipit/broadcast/components/props";
import QualityField from "@blipit/broadcast/components/QualityField";
import type { BroadcastSettings } from "@blipit/broadcast/components/settings";
import { ChannelField, MotionField, SoundField } from "@blipit/broadcast/components/settingsFields";

interface Props {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  picture: Pick<PictureControls, "autoLevel" | "size">;
  /** Another quality needs another picture. */
  isLoading: boolean;
}

/** The settings that practice shares with the 3D game. A change counts for both. */
const PictureAndSound: React.FunctionComponent<Props> = ({
  settings,
  onChange,
  picture,
  isLoading,
}) => {
  const shared = { settings, onChange };
  return (
    <>
      <SoundField {...shared} />
      <ChannelField {...shared} channel="crowd" label="Crowd" />
      <ChannelField {...shared} channel="effects" label="Field sounds" />
      <QualityField {...shared} picture={picture} />
      <MotionField {...shared} />
      <Note>These count for 3D games too.</Note>
      <Note role="status">{isLoading ? "The new picture is loading…" : ""}</Note>
    </>
  );
};

export default PictureAndSound;
