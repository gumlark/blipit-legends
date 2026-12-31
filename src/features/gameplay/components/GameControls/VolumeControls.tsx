import * as React from "react";

import {
  DEFAULT_BROADCAST_SETTINGS,
  effectiveVolume,
  overallVolume,
  settingsForPresentation,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { VolumeRow } from "@gumlark/blipit-components/game/Volume/index";

type Props = {
  showLabels?: boolean;
  showAlerts?: boolean;
  announcementVolume: number;
  musicVolume: number;
  alertVolume: number;
  onAlertVolumeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleAlertMute: () => void;
  onAnnouncementVolumeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onMusicVolumeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleAnnouncementMute: () => void;
  onToggleMusicMute: () => void;
};

const Rows: React.FunctionComponent<Props> = ({
  showLabels,
  showAlerts = true,
  announcementVolume,
  musicVolume,
  alertVolume,
  onAlertVolumeChange,
  onToggleAlertMute,
  onAnnouncementVolumeChange,
  onMusicVolumeChange,
  onToggleAnnouncementMute,
  onToggleMusicMute,
}) => (
  <>
    <VolumeRow
      volume={announcementVolume}
      label={showLabels && "Announcers"}
      muteLabel="announcements"
      sliderLabel="Announcement volume"
      onToggle={onToggleAnnouncementMute}
      onChange={onAnnouncementVolumeChange}
    />
    <VolumeRow
      volume={musicVolume}
      label={showLabels && "Music"}
      muteLabel="music"
      sliderLabel="Music volume"
      icon="music"
      onToggle={onToggleMusicMute}
      onChange={onMusicVolumeChange}
    />
    {showAlerts && (
      <VolumeRow
        volume={alertVolume}
        icon="bell"
        label={showLabels && "Alerts"}
        muteLabel="alerts"
        sliderLabel="Alert volume"
        onToggle={onToggleAlertMute}
        onChange={onAlertVolumeChange}
      />
    )}
  </>
);

/** The field shows the game masters, but a silent Radio channel must read as silent here too. */
function RadioRows(props: Props) {
  const [saved, update] = useBroadcastSettings();
  const field = settingsForPresentation(saved, "field");
  const channel = (
    key: "booth" | "music",
    master: number,
    toggle: () => void,
    change: Props["onMusicVolumeChange"],
  ) => {
    if (effectiveVolume(field, key) > 0) return { level: master, toggle, change };
    // Only the user turning this channel up can lift a saved mute or a zero fader.
    const restore = () => {
      const level = saved.volumes[key] || DEFAULT_BROADCAST_SETTINGS.volumes[key];
      update({
        volumes: { ...saved.volumes, [key]: level },
        ...(overallVolume(saved) === 0 && {
          sound: saved.sound || DEFAULT_BROADCAST_SETTINGS.sound,
          soundOff: false,
        }),
        muted: { ...saved.muted, [key]: false },
        ...(key === "booth" && {
          announcers: { ...saved.announcers, radio: field.commentary },
          quietView: undefined,
        }),
      });
    };
    return {
      level: 0,
      toggle: () => {
        restore();
        if (master === 0) toggle();
      },
      change: (event: React.ChangeEvent<HTMLInputElement>) => {
        if (Number(event.target.value) > 0) restore();
        change(event);
      },
    };
  };
  const speech = channel(
    "booth",
    props.announcementVolume,
    props.onToggleAnnouncementMute,
    props.onAnnouncementVolumeChange,
  );
  const music = channel(
    "music",
    props.musicVolume,
    props.onToggleMusicMute,
    props.onMusicVolumeChange,
  );
  return (
    <Rows
      {...props}
      announcementVolume={speech.level}
      onToggleAnnouncementMute={speech.toggle}
      onAnnouncementVolumeChange={speech.change}
      musicVolume={music.level}
      onToggleMusicMute={music.toggle}
      onMusicVolumeChange={music.change}
    />
  );
}

export default function VolumeControls({ radio, ...props }: Props & { radio?: boolean }) {
  return radio ? <RadioRows {...props} /> : <Rows {...props} />;
}
