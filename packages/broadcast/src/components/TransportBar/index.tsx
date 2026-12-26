import * as React from "react";

import { type PanelName, TransportBar as SharedTransport } from "@gumlark/blipit-tv";

import Icon from "../Icon";
import type { PlaybackControls } from "../props";
import type { BroadcastSettings } from "../settings";
import { CAMERA_OPTIONS, PACING_OPTIONS } from "../settings";
import { IconButton, SelectBox } from "../shared.styles";
import { Bar, ManagerLabel, QuickSelects, SkipLabel } from "./styles";

export type { PanelName } from "@gumlark/blipit-tv";

type Props = {
  playback: PlaybackControls;
  settings: BroadcastSettings;
  onSettingsChange: (patch: Partial<BroadcastSettings>) => void;
  /** False in spectator games, where the panel only tunes the AI. */
  canManage: boolean;
  gameOver: boolean;
  openPanel: PanelName | null;
  onTogglePanel: (panel: PanelName) => void;
};

const slots = { Bar, Icon, IconButton, SelectBox, ManagerLabel, QuickSelects, SkipLabel };
const TransportBar: React.FunctionComponent<Props> = (props) => (
  <SharedTransport<BroadcastSettings["pacing"], BroadcastSettings["camera"]>
    {...props}
    slots={slots}
    pacingOptions={PACING_OPTIONS}
    cameraOptions={CAMERA_OPTIONS}
  />
);
export default TransportBar;
