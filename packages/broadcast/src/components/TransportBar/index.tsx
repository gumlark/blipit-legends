import * as React from "react";

import { type PanelName, TransportBar as SharedTransport } from "@gumlark/blipit-tv";

import Icon from "../Icon";
import type { PlaybackControls } from "../props";
import type { BroadcastSettings } from "../settings";
import { CAMERA_OPTIONS, PACING_OPTIONS } from "../settings";
import { IconButton, SelectBox } from "../shared.styles";
import { AudioBarLayout, Bar, ManagerLabel, QuickSelects, ReplayHint, SkipLabel } from "./styles";

export type { PanelName } from "@gumlark/blipit-tv";

type Props = {
  field?: boolean;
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
const replayHint = "Replay is unavailable in audio-only mode. Turn on Show field or choose TV.";
const ReplayHintId = React.createContext<string | undefined>(undefined);

function AudioBar(props: React.ComponentPropsWithoutRef<"div">) {
  const id = React.useId();
  return (
    <ReplayHintId.Provider value={id}>
      <AudioBarLayout>
        <Bar {...props} aria-describedby={id} />
        <ReplayHint id={id} tabIndex={0}>
          {replayHint}
        </ReplayHint>
      </AudioBarLayout>
    </ReplayHintId.Provider>
  );
}

function AudioButton(props: React.ComponentPropsWithoutRef<"button">) {
  const id = React.useContext(ReplayHintId);
  if (props["aria-label"] !== "Replay the last play") return <IconButton {...props} />;
  return <IconButton {...props} disabled aria-describedby={id} />;
}
const audioSlots = { ...slots, Bar: AudioBar, IconButton: AudioButton };

const TransportBar: React.FunctionComponent<Props> = ({ field, ...props }) => {
  const audioOnly = props.settings.watching === "radio" && !field;
  return (
    <SharedTransport<BroadcastSettings["pacing"], BroadcastSettings["camera"]>
      {...props}
      playback={audioOnly ? { ...props.playback, onReplay: null } : props.playback}
      // Use the same six-button layout for every screen. The library's seat
      // layout keeps Replay in place and leaves Camera in the TV settings.
      settings={{ ...props.settings, watching: "seat" }}
      slots={audioOnly ? audioSlots : slots}
      pacingOptions={PACING_OPTIONS}
      cameraOptions={CAMERA_OPTIONS}
    />
  );
};
export default TransportBar;
