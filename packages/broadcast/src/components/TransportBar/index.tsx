import * as React from "react";

import { type PanelName as SharedPanel, TransportBar as SharedTransport } from "@gumlark/blipit-tv";

import CameraIcon from "../CameraIcon";
import Icon from "../Icon";
import type { PlaybackControls } from "../props";
import type { BroadcastSettings } from "../settings";
import { CAMERA_OPTIONS, PACING_OPTIONS } from "../settings";
import { IconButton, SelectBox } from "../shared.styles";
import {
  AudioBarLayout,
  Bar,
  CameraLabel,
  ManagerLabel,
  QuickSelects,
  ReplayHint,
  SkipLabel,
} from "./styles";

/** The seats and the people stand in the camera panel. */
export type PanelName = Exclude<SharedPanel, "seat" | "eyes"> | "camera";

type Props = {
  field?: boolean;
  /** False while this device can't show 3D, so there are no cameras. */
  hasPicture?: boolean;
  playback: PlaybackControls;
  settings: BroadcastSettings;
  onSettingsChange: (patch: Partial<BroadcastSettings>) => void;
  /** False in spectator games, where the panel only tunes the AI. */
  canManage: boolean;
  gameOver: boolean;
  openPanel: PanelName | null;
  onTogglePanel: (panel: PanelName) => void;
};

/** Null where there is no picture to take from anywhere else. */
const CameraContext = React.createContext<{ open: boolean; onToggle: () => void } | null>(null);

/** The library's bar has no camera button. Ours stands before Manager, which every layout has. */
function BarButton(props: React.ComponentPropsWithoutRef<"button">) {
  const camera = React.useContext(CameraContext);
  const name = props["aria-label"];
  return (
    <>
      {camera && (name === "Manager" || name === "Simulation") && (
        <IconButton
          type="button"
          onClick={camera.onToggle}
          aria-expanded={camera.open}
          aria-label="Camera"
          title="Camera"
          data-testid="camera-button"
        >
          <CameraIcon />
          <CameraLabel>Camera</CameraLabel>
        </IconButton>
      )}
      <IconButton {...props} />
    </>
  );
}

const slots = {
  Bar,
  Icon,
  IconButton: BarButton,
  SelectBox,
  ManagerLabel,
  QuickSelects,
  SkipLabel,
};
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

const TransportBar: React.FunctionComponent<Props> = ({
  field,
  hasPicture = true,
  openPanel,
  ...props
}) => {
  const onRadio = props.settings.watching === "radio";
  const audioOnly = onRadio && !field;
  const camera = {
    open: openPanel === "camera",
    onToggle: () => props.onTogglePanel("camera"),
  };
  return (
    <CameraContext.Provider value={onRadio || !hasPicture ? null : camera}>
      <SharedTransport<BroadcastSettings["pacing"], BroadcastSettings["camera"]>
        {...props}
        openPanel={openPanel === "camera" ? null : openPanel}
        onTogglePanel={(panel) =>
          props.onTogglePanel(panel === "seat" || panel === "eyes" ? "camera" : panel)
        }
        playback={audioOnly ? { ...props.playback, onReplay: null } : props.playback}
        // The same buttons on every screen: the library's seat layout keeps Replay
        // in place and leaves out its own list of cameras.
        settings={{ ...props.settings, watching: "seat" }}
        slots={audioOnly ? audioSlots : slots}
        pacingOptions={PACING_OPTIONS}
        cameraOptions={CAMERA_OPTIONS}
      />
    </CameraContext.Provider>
  );
};
export default TransportBar;
