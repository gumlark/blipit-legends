import * as React from "react";

import type { AudioChannel } from "../audio/types";
import { SelectField, SwitchField, VolumeField } from "./panel/fields";
import type { BroadcastSettings } from "./settings";
import { CAPTION_SIZES, MOTION_OPTIONS, overallVolume } from "./settings";
import { BoothCaption } from "./shared.styles";

/**
 * Settings that every 3D picture has, for the broadcast's own panel and for batting practice.
 * `QualityField` beside this file is one of them.
 */
interface Props {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
}

/** Moving a channel also takes it off mute. */
export const withVolume = (
  settings: BroadcastSettings,
  channel: AudioChannel,
  volume: number,
): Partial<BroadcastSettings> => ({
  volumes: { ...settings.volumes, [channel]: volume },
  muted: { ...settings.muted, [channel]: false },
});

/** One of the channels, with nothing else that could have muted it. */
export const ChannelField: React.FunctionComponent<
  Props & { channel: AudioChannel; label: string }
> = ({ settings, onChange, channel, label }) => {
  const muted = settings.muted[channel];
  return (
    <VolumeField
      label={label}
      volume={muted ? 0 : settings.volumes[channel]}
      onVolume={(volume) => onChange(withVolume(settings, channel, volume))}
      mute={{
        label: `Mute ${label.toLowerCase()}`,
        pressed: muted,
        onClick: () => onChange({ muted: { ...settings.muted, [channel]: !muted } }),
      }}
    />
  );
};

export const restoreSound = (settings: BroadcastSettings) => ({
  sound: settings.sound || 1,
  soundOff: false,
});

/** Over all the channels. */
export const SoundField: React.FunctionComponent<Props> = ({ settings, onChange }) => {
  const overall = overallVolume(settings);
  return (
    <VolumeField
      label="Sound"
      volume={overall}
      onVolume={(sound) => onChange({ sound, soundOff: false })}
      mute={{
        label: "Mute all sound",
        pressed: overall === 0,
        onClick: () => onChange(overall === 0 ? restoreSound(settings) : { soundOff: true }),
      }}
    />
  );
};

/** What the announcers say, to read. */
export const CaptionFields: React.FunctionComponent<Props> = ({ settings, onChange }) => (
  <>
    <SwitchField
      label="Captions"
      checked={settings.captions}
      onChange={(captions) => onChange({ captions })}
    />
    <SelectField
      label="Caption size"
      value={settings.captionSize}
      options={CAPTION_SIZES}
      onChange={(captionSize) => onChange({ captionSize })}
    />
    <BoothCaption $larger={settings.captionSize === "larger"}>
      <strong>Sample call</strong>Two outs. Runner on second.
    </BoothCaption>
  </>
);

export const MotionField: React.FunctionComponent<Props> = ({ settings, onChange }) => (
  <SelectField
    label="Motion"
    value={settings.motion}
    options={MOTION_OPTIONS}
    onChange={(motion) => onChange({ motion })}
    hint="Choose Reduce for steadier cameras and fewer animated effects."
  />
);
