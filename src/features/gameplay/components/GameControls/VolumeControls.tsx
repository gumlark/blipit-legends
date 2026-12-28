import * as React from "react";

import { VolumeRow } from "@gumlark/blipit-components/game/Volume/index";

type Props = {
  showLabels?: boolean;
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

const VolumeControls: React.FunctionComponent<Props> = ({
  showLabels,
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
    <VolumeRow
      volume={alertVolume}
      icon="bell"
      label={showLabels && "Alerts"}
      muteLabel="alerts"
      sliderLabel="Alert volume"
      onToggle={onToggleAlertMute}
      onChange={onAlertVolumeChange}
    />
  </>
);

export default VolumeControls;
