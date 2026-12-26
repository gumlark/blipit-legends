import * as React from "react";

import { VolumeRow } from "@gumlark/blipit-components/game/Volume/index";

type Props = {
  showLabels?: boolean;
  announcementVolume: number;
  alertVolume: number;
  onAnnouncementVolumeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onAlertVolumeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleAnnouncementMute: () => void;
  onToggleAlertMute: () => void;
};

const VolumeControls: React.FunctionComponent<Props> = ({
  showLabels,
  announcementVolume,
  alertVolume,
  onAnnouncementVolumeChange,
  onAlertVolumeChange,
  onToggleAnnouncementMute,
  onToggleAlertMute,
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
      volume={alertVolume}
      label={showLabels && "Music"}
      muteLabel="music"
      sliderLabel="Music volume"
      icon="music"
      onToggle={onToggleAlertMute}
      onChange={onAlertVolumeChange}
    />
  </>
);

export default VolumeControls;
