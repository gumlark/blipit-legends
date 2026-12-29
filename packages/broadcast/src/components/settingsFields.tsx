import * as React from "react";

import type { AudioChannel } from "../audio/types";
import Icon from "./Icon";
import type { BroadcastSettings } from "./settings";
import { MOTION_OPTIONS, overallVolume } from "./settings";
import { Channel, Field } from "./SettingsPanel/styles";
import { IconButton, SelectBox } from "./shared.styles";
import { Note } from "./VoicePackSection/styles";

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

interface VolumeProps {
  label: string;
  /** From 0 to 1, as it is heard. */
  volume: number;
  disabled?: boolean;
  onVolume: (volume: number) => void;
  mute: { label: string; pressed?: boolean; disabled?: boolean; onClick: () => void };
}

export const VolumeField: React.FunctionComponent<VolumeProps> = ({
  label,
  volume,
  disabled,
  onVolume,
  mute,
}) => (
  <Channel>
    <span>{label}</span>
    <input
      type="range"
      min={0}
      max={100}
      step={5}
      disabled={disabled}
      value={Math.round(volume * 100)}
      onChange={(event) => onVolume(Number(event.target.value) / 100)}
      aria-label={`${label} volume`}
    />
    <IconButton
      type="button"
      disabled={mute.disabled}
      aria-pressed={mute.pressed}
      aria-label={mute.label}
      onClick={mute.onClick}
    >
      <Icon name={volume === 0 ? "mute" : "sound"} />
    </IconButton>
  </Channel>
);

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
        onClick: () =>
          onChange(
            overall === 0 ? { sound: settings.sound || 1, soundOff: false } : { soundOff: true },
          ),
      }}
    />
  );
};

export const MotionField: React.FunctionComponent<Props> = ({ settings, onChange }) => {
  const hint = React.useId();
  return (
    <>
      <Field>
        Motion
        <SelectBox
          value={settings.motion}
          aria-describedby={hint}
          onChange={(event) =>
            onChange({ motion: event.target.value as BroadcastSettings["motion"] })
          }
        >
          {MOTION_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectBox>
      </Field>
      <Note id={hint}>Choose Reduce for steadier cameras and fewer animated effects.</Note>
    </>
  );
};
