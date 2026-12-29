import * as React from "react";

import AnnouncerField from "../AnnouncerField";
import Icon from "../Icon";
import OfflineSection from "../OfflineSection";
import type { AlertControls, PictureControls, RadioMutes, VoiceControls } from "../props";
import QualityField from "../QualityField";
import type { BroadcastSettings, Watching } from "../settings";
import {
  CAPTION_SIZES,
  CHANNELS,
  channelVolume,
  labelOf,
  MOTION_OPTIONS,
  overallVolume,
  PACING_OPTIONS,
  QUALITY_OPTIONS,
} from "../settings";
import { BoothCaption, IconButton, SelectBox } from "../shared.styles";
import VoicePackSection from "../VoicePackSection";
import { Note } from "../VoicePackSection/styles";
import { Channel, Check, Field, Keys, PageRow, Pages } from "./styles";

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
  /** Null on the first page. */
  page: SettingsPage | null;
  onPage: (page: SettingsPage) => void;
};

export type SettingsPage = "captions" | "volumes" | "picture" | "motion";

/** Titles of the second pages, and their rows on the first. */
export const settingsPages = (hasKeyboard: boolean): Record<SettingsPage, string> => ({
  captions: "Captions and voices",
  volumes: "Volumes",
  picture: "Picture quality",
  motion: hasKeyboard ? "Motion and shortcuts" : "Motion",
});

type ChoiceKey = "pacing" | "captionSize" | "motion";

const SettingsPanel: React.FunctionComponent<Props> = ({
  field = false,
  settings,
  onChange,
  picture,
  alerts,
  radioMutes,
  voice,
  hasKeyboard,
  page,
  onPage,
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
  const toggle = (key: "captions" | "shortcuts", label: string) => (
    <Check>
      {label}
      <input
        type="checkbox"
        checked={settings[key]}
        onChange={(e) => onChange({ [key]: e.target.checked })}
      />
    </Check>
  );

  if (page === "captions")
    return (
      <div data-testid="broadcast-settings">
        {toggle("captions", "Captions")}
        {choice("captionSize", "Caption size", CAPTION_SIZES)}
        <BoothCaption $larger={settings.captionSize === "larger"}>
          <strong>Sample call</strong>Two outs. Runner on second.
        </BoothCaption>
        <VoicePackSection
          voice={{ ...voice, muted: !!announcements || channelVolume(settings, "booth") === 0 }}
        />
      </div>
    );
  if (page === "volumes")
    return (
      <div data-testid="broadcast-settings">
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
      </div>
    );
  if (page === "picture" && picture)
    return (
      <div data-testid="broadcast-settings">
        <QualityField settings={settings} picture={picture} onChange={onChange} />
        <OfflineSection />
      </div>
    );
  if (page === "motion")
    return (
      <div data-testid="broadcast-settings">
        {choice("motion", "Motion", MOTION_OPTIONS)}
        <Note id={motionHint}>Choose Reduce for steadier cameras and fewer animated effects.</Note>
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
      </div>
    );

  const overall = overallVolume(settings);
  const quiet =
    alerts.volume === 0 || CHANNELS.some(({ value }) => channelVolume(settings, value) === 0);
  const now: Record<SettingsPage, string> = {
    captions: settings.captions ? `On, ${settings.captionSize} size` : "Off",
    volumes: quiet ? "Some are off" : "Crowd, music and more",
    picture: `${labelOf(QUALITY_OPTIONS, settings.quality)}, ${settings.renderScale}%`,
    motion: labelOf(MOTION_OPTIONS, settings.motion),
  };
  const titles = settingsPages(hasKeyboard);
  const pages = (["captions", "volumes", "picture", "motion"] as const).filter(
    (name) => name !== "picture" || picture,
  );
  return (
    <div data-testid="broadcast-settings">
      <Channel>
        <span>Sound</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(overall * 100)}
          onChange={(e) => onChange({ sound: Number(e.target.value) / 100, soundOff: false })}
          aria-label="Sound volume"
        />
        <IconButton
          type="button"
          aria-pressed={overall === 0}
          aria-label="Mute all sound"
          onClick={() =>
            onChange(
              overall === 0 ? { sound: settings.sound || 1, soundOff: false } : { soundOff: true },
            )
          }
        >
          <Icon name={overall === 0 ? "mute" : "sound"} />
        </IconButton>
      </Channel>
      {choice("pacing", "Speed", PACING_OPTIONS)}
      {announcements ? (
        <Note>Unmute Commentary under Volumes to hear the announcers again.</Note>
      ) : (
        <AnnouncerField settings={settings} onChange={onChange} />
      )}
      <Pages>
        {pages.map((name) => (
          <li key={name}>
            <PageRow type="button" data-page={name} onClick={() => onPage(name)}>
              <strong>{titles[name]}</strong>
              <span>{now[name]}</span>
            </PageRow>
          </li>
        ))}
      </Pages>
    </div>
  );
};

export default SettingsPanel;
