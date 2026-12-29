import * as React from "react";

import type { AudioChannel } from "../../audio/types";
import AnnouncerField from "../AnnouncerField";
import Icon from "../Icon";
import OfflineSection from "../OfflineSection";
import { PageList, SelectField, SwitchField, VolumeField } from "../panel/fields";
import { Channel, Keys, Note } from "../panel/styles";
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
import { MotionField, SoundField, withVolume } from "../settingsFields";
import { BoothCaption, IconButton } from "../shared.styles";
import VoicePackSection from "../VoicePackSection";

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
  volumes: "All volumes",
  picture: "Picture quality",
  motion: hasKeyboard ? "Motion and shortcuts" : "Motion",
});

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
  const announcements = radioMutes?.announcements;
  const music = radioMutes?.music;
  const silent = !!announcements && !!music;
  if (page === "captions")
    return (
      <div data-testid="broadcast-settings">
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
        <VoicePackSection
          voice={{ ...voice, muted: !!announcements || channelVolume(settings, "booth") === 0 }}
        />
      </div>
    );
  if (page === "volumes")
    return (
      <div data-testid="broadcast-settings">
        {overallVolume(settings) === 0 && (
          <Note>All sound is off. Turn Sound up on the page before to hear these.</Note>
        )}
        {silent && <Note>Unmute Commentary or Stadium music to hear the crowd and field.</Note>}
        {CHANNELS.map(({ value: channel, label }) => {
          const restore =
            channel === "booth" ? announcements : channel === "music" ? music : undefined;
          const blocked = silent || !!restore || (channel === "pa" && !!announcements);
          const muted = blocked || settings.muted[channel];
          return (
            <VolumeField
              key={channel}
              label={label}
              volume={muted ? 0 : settings.volumes[channel]}
              disabled={blocked}
              onVolume={(volume) => onChange(withVolume(settings, channel, volume))}
              mute={{
                label: restore
                  ? channel === "booth"
                    ? "Unmute announcements and PA"
                    : "Unmute music"
                  : `Mute ${label.toLowerCase()}`,
                pressed: restore ? undefined : muted,
                disabled: blocked && !restore,
                onClick:
                  restore ?? (() => onChange({ muted: { ...settings.muted, [channel]: !muted } })),
              }}
            />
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
        <MotionField settings={settings} onChange={onChange} />
        {hasKeyboard && (
          <>
            <SwitchField
              label="Keyboard shortcuts"
              checked={settings.shortcuts}
              onChange={(shortcuts) => onChange({ shortcuts })}
            />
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

  const isOff = (channel: AudioChannel) =>
    channelVolume(settings, channel) === 0 ||
    silent ||
    (channel === "music" ? !!music : (channel === "booth" || channel === "pa") && !!announcements);
  const off = CHANNELS.filter(({ value }) => isOff(value)).length + (alerts.volume === 0 ? 1 : 0);
  const now: Record<SettingsPage, string> = {
    volumes: `Crowd, announcers, music${off > 0 ? `. ${off} off` : ""}`,
    captions: settings.captions ? `On, ${settings.captionSize} size` : "Off",
    picture: `${labelOf(QUALITY_OPTIONS, settings.quality)}, ${settings.renderScale}%`,
    motion: labelOf(MOTION_OPTIONS, settings.motion),
  };
  const titles = settingsPages(hasKeyboard);
  const pages = (["volumes", "captions", "picture", "motion"] as const)
    .filter((name) => name !== "picture" || picture)
    .map((name) => ({ name, title: titles[name], now: now[name] }));
  return (
    <div data-testid="broadcast-settings">
      <SoundField settings={settings} onChange={onChange} />
      <PageList pages={pages.filter(({ name }) => name === "volumes")} onPage={onPage} />
      <SelectField
        label="Speed"
        value={settings.pacing}
        options={PACING_OPTIONS}
        onChange={(pacing) => onChange({ pacing })}
      />
      {announcements ? (
        <Note>Unmute Commentary under All volumes to hear the announcers again.</Note>
      ) : (
        <AnnouncerField settings={settings} onChange={onChange} />
      )}
      <PageList pages={pages.filter(({ name }) => name !== "volumes")} onPage={onPage} />
    </div>
  );
};

export default SettingsPanel;
