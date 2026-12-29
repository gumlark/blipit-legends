import * as React from "react";

import AnnouncerField from "../AnnouncerField";
import Icon from "../Icon";
import OfflineSection from "../OfflineSection";
import type { AlertControls, PictureControls, RadioMutes, VoiceControls } from "../props";
import QualityField from "../QualityField";
import type { BroadcastSettings, Watching } from "../settings";
import {
  CAMERA_OPTIONS,
  CAPTION_SIZES,
  CHANNELS,
  effectiveVolume,
  MOTION_OPTIONS,
  PACING_OPTIONS,
} from "../settings";
import { BoothCaption, IconButton, SelectBox } from "../shared.styles";
import VoicePackSection from "../VoicePackSection";
import { Note } from "../VoicePackSection/styles";
import { Channel, Check, Field, Group, GroupTitle, Keys } from "./styles";

const SHORTCUT_HELP = [
  ["K", "Pause or play"],
  ["N", "Next play"],
  ["R", "Replay"],
  ["C", "Change camera"],
  ["F", "Full screen"],
] as const;
/** What C does inside the park, where there are no cameras to change. */
const C_IN_PARK: Partial<Record<Watching, string>> = {
  seat: "Look at the big screen",
  eyes: "Change person",
};
/** The overhead field supports replay, but only TV has camera controls. */
const shortcutHelp = (watching: Watching, field: boolean) =>
  SHORTCUT_HELP.filter(
    ([key]) => watching !== "radio" || (key !== "C" && (key !== "R" || field)),
  ).map(([key, action]) => [key, key === "C" ? (C_IN_PARK[watching] ?? action) : action]);

type Props = {
  field?: boolean;
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
  /** Null when there is no picture to set up. */
  picture: PictureControls | null;
  alerts: AlertControls;
  radioMutes?: RadioMutes;
  voice: VoiceControls;
  /** Shortcuts are only worth mentioning to someone who can press a key. */
  hasKeyboard: boolean;
};

type ChoiceKey = "pacing" | "camera" | "captionSize" | "motion";

const SettingsPanel: React.FunctionComponent<Props> = ({
  field = false,
  settings,
  onChange,
  picture,
  alerts,
  radioMutes,
  voice,
  hasKeyboard,
}) => {
  const motionHint = React.useId();
  const announcements = radioMutes?.announcements;
  const music = radioMutes?.music;
  const silent = !!announcements && !!music;
  const choice = (
    key: ChoiceKey,
    label: string,
    options: readonly { value: string; label: string }[],
  ) => (
    <Field>
      {label}
      <SelectBox
        value={settings[key]}
        aria-describedby={key === "motion" ? motionHint : undefined}
        onChange={(e) => onChange({ [key]: e.target.value })}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectBox>
    </Field>
  );
  const toggle = (key: "captions" | "shortcuts" | "replays", label: string) => (
    <Check>
      {label}
      <input
        type="checkbox"
        checked={settings[key]}
        onChange={(e) => onChange({ [key]: e.target.checked })}
      />
    </Check>
  );

  return (
    <div data-testid="broadcast-settings">
      <Group>
        <GroupTitle>Commentary</GroupTitle>
        {announcements ? (
          <Note>Unmute Commentary under Sound to restore announcements and PA.</Note>
        ) : (
          <AnnouncerField settings={settings} onChange={onChange} />
        )}
        {toggle("captions", "Captions")}
        {choice("captionSize", "Caption size", CAPTION_SIZES)}
        <BoothCaption $larger={settings.captionSize === "larger"}>
          <strong>Sample call</strong>Two outs. Runner on second.
        </BoothCaption>
        <VoicePackSection
          voice={{ ...voice, muted: !!announcements || effectiveVolume(settings, "booth") === 0 }}
        />
      </Group>
      <Group>
        <GroupTitle>Broadcast</GroupTitle>
        {choice("pacing", "Speed", PACING_OPTIONS)}
        {choice("motion", "Motion", MOTION_OPTIONS)}
        <Note id={motionHint}>Choose Reduce for steadier cameras and fewer animated effects.</Note>
        {settings.watching === "tv" && choice("camera", "Camera", CAMERA_OPTIONS)}
        {settings.watching === "tv" && toggle("replays", "Show replays automatically")}
        {hasKeyboard && (
          <>
            {toggle("shortcuts", "Keyboard shortcuts")}
            <Keys>
              {shortcutHelp(settings.watching, field).map(([key, action]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </Keys>
          </>
        )}
      </Group>
      <Group>
        <GroupTitle>Sound</GroupTitle>
        {silent && <Note>Unmute Commentary or Stadium music to hear the crowd and field.</Note>}
        {CHANNELS.map(({ value: channel, label }) => {
          const restore =
            channel === "booth" ? announcements : channel === "music" ? music : undefined;
          const blocked = silent || !!restore || (channel === "pa" && !!announcements);
          const muted = blocked || settings.muted[channel];
          return (
            <Channel key={channel}>
              <span>{label}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={blocked}
                value={muted ? 0 : Math.round(settings.volumes[channel] * 100)}
                onChange={(e) => {
                  const volume = Number(e.target.value) / 100;
                  onChange({
                    volumes: { ...settings.volumes, [channel]: volume },
                    muted: { ...settings.muted, [channel]: false },
                  });
                }}
                aria-label={`${label} volume`}
              />
              <IconButton
                type="button"
                disabled={blocked && !restore}
                aria-pressed={restore ? undefined : muted}
                aria-label={
                  restore
                    ? channel === "booth"
                      ? "Unmute announcements and PA"
                      : "Unmute music"
                    : `Mute ${label.toLowerCase()}`
                }
                onClick={
                  restore ?? (() => onChange({ muted: { ...settings.muted, [channel]: !muted } }))
                }
              >
                <Icon name={muted ? "mute" : "sound"} />
              </IconButton>
            </Channel>
          );
        })}
        <Channel>
          <span>Manager alerts</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={alerts.volume}
            onChange={alerts.onVolumeChange}
            aria-label="Manager alerts volume"
          />
          <IconButton
            type="button"
            aria-pressed={alerts.volume === 0}
            aria-label="Mute manager alerts"
            onClick={alerts.onToggleMute}
          >
            <Icon name={alerts.volume === 0 ? "mute" : "sound"} />
          </IconButton>
        </Channel>
      </Group>
      {picture && (
        <Group>
          <GroupTitle>Picture</GroupTitle>
          {picture.renderer && <Note role="status">Live TV · {picture.renderer}</Note>}
          <QualityField settings={settings} picture={picture} onChange={onChange} />
          <OfflineSection />
        </Group>
      )}
    </div>
  );
};

export default SettingsPanel;
