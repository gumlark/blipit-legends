import * as React from "react";

import type { EyesChoice } from "@blipit/scene3d/renderer/eyes/roles";
import { isEyesRole } from "@blipit/scene3d/renderer/eyes/roles";
import type { SeatChoice } from "@blipit/scene3d/renderer/seat/seats";
import type { QualityLevel, TimeOfDay } from "@blipit/scene3d/renderer/types";
import type { Pacing, ShotKind } from "@blipit/scene3d/timeline/types";
import { isTimeOfDay } from "@shared/utils/timeOfDay";
import { useLocalStorage } from "usehooks-ts";

import type { AudioChannel } from "../audio/types";
import type { CommentaryStyle, VoiceEngineKind } from "../booth/types";
import { isAppleTouch } from "../isTouch";
import { SPEED_SLOW, SPEED_STEPS } from "./pacing";

export type CameraChoice = "auto" | "free" | ShotKind;
export type QualityChoice = "auto" | QualityLevel;
export type RenderScale = 50 | 75 | 100 | 125;
/** The player's answer about downloading the studio voices. "wifi" waits for Wi-Fi. */
export type VoiceChoice = "ask" | "wifi" | "yes" | "no";
export type AnnouncerChoice = CommentaryStyle | "off";
/** How to follow the game: television, sound alone, a seat in the stands, or somebody's own eyes. */
export type Watching = "tv" | "radio" | "seat" | "eyes";

export type Presentation = "tv" | "field" | "audio";
export type GameView = "classic" | "broadcast";
type TVView = Exclude<Watching, "radio">;

/** TV and Radio share one pace and mixer. The saved view vocabulary stays compatible. */
export interface BroadcastSettings {
  watching: Watching;
  /** Remember a deliberate change of picture separately from the active gameView. */
  radioDisplay?: "field" | "audio";
  lastTV?: TVView;
  /** Only a mute applied automatically on entry may be lifted on leaving this view. */
  quietView?: Watching;
  /** A Radio mute chosen while a different saved view is being shown as a field. */
  radioMute?: boolean;
  /** The announcers last used with each way of watching, once it has been left. */
  announcers: Partial<Record<Watching, AnnouncerChoice>>;
  /** Where the viewer sits. Null until they have chosen. */
  seat: SeatChoice | null;
  /** Through whose eyes the viewer watches. Null until they have chosen. */
  eyes: EyesChoice | null;
  pacing: Pacing;
  camera: CameraChoice;
  /** Slow-motion replays of big plays without being asked. */
  replays: boolean;
  quality: QualityChoice;
  renderScale: RenderScale;
  showFps: boolean;
  /** For games saved before they had a time of their own. Nothing changes it any more. */
  timeOfDay: TimeOfDay;
  commentary: CommentaryStyle;
  studioVoices: VoiceChoice;
  captions: boolean;
  captionSize: "standard" | "larger";
  motion: "device" | "reduce";
  /** Single-letter shortcuts; can be turned off for speech-input users. */
  shortcuts: boolean;
  /** Over all the channels below, which keep their own levels. */
  sound: number;
  soundOff: boolean;
  independentMusic?: true;
  volumes: Record<AudioChannel, number>;
  muted: Record<AudioChannel, boolean>;
}

type Option<T> = { value: T; label: string };

export const labelOf = <T>(options: Option<T>[], value: T): string =>
  options.find((option) => option.value === value)?.label ?? "";

export const WATCH_OPTIONS: Option<Watching>[] = [
  { value: "tv", label: "TV" },
  { value: "radio", label: "Radio" },
  { value: "seat", label: "A seat in the park" },
  { value: "eyes", label: "A player or umpire" },
];

export const CAPTION_SIZES: Option<BroadcastSettings["captionSize"]>[] = [
  { value: "standard", label: "Standard" },
  { value: "larger", label: "Larger" },
];

export const MOTION_OPTIONS: Option<BroadcastSettings["motion"]>[] = [
  { value: "device", label: "Same as my device" },
  { value: "reduce", label: "Reduce" },
];

export const PACING_OPTIONS: Option<Pacing>[] = [
  { value: "realistic", label: "Realistic" },
  { value: "brisk", label: "Brisk" },
  { value: "fast", label: "Fast" },
  { value: "instant", label: "Instant" },
];

export const CAMERA_OPTIONS: Option<CameraChoice>[] = [
  { value: "auto", label: "Follow the action" },
  { value: "center_field", label: "Center field" },
  { value: "behind_plate", label: "Behind the plate" },
  { value: "behind_pitcher", label: "Behind the pitcher" },
  { value: "infield_action", label: "Infield" },
  { value: "wide", label: "Wide" },
  { value: "overview", label: "Overhead" },
  { value: "free", label: "Move it yourself" },
];

export const QUALITY_OPTIONS: Option<QualityChoice>[] = [
  { value: "auto", label: "Automatic" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "ultra", label: "Ultra" },
];

/**
 * Ultra takes more memory than an iPhone or iPad gives a page, which then ends without a word.
 * One saved before they stopped offering it goes, with the resolution chosen for it.
 */
export const qualityOptions = (): Option<QualityChoice>[] =>
  isAppleTouch() ? QUALITY_OPTIONS.filter(({ value }) => value !== "ultra") : QUALITY_OPTIONS;

const forDevice = (settings: BroadcastSettings): BroadcastSettings =>
  settings.quality === "ultra" && isAppleTouch()
    ? {
        ...settings,
        quality: "auto",
        renderScale: settings.renderScale === 125 ? 100 : settings.renderScale,
      }
    : settings;

export const RESOLUTION_OPTIONS: Option<RenderScale>[] = [
  { value: 50, label: "50%" },
  { value: 75, label: "75%" },
  { value: 100, label: "100% (default)" },
  { value: 125, label: "Up to 125%" },
];

// Keep the recorded pack's "radio" key. Both former styles now hear the detailed call.
const BROADCAST = "radio" as const;
export const ANNOUNCER_OPTIONS: Option<AnnouncerChoice>[] = [
  { value: BROADCAST, label: "BlipIt Broadcast" },
  { value: "off", label: "Off" },
];

const legacyAnnouncers = (value: unknown): AnnouncerChoice | undefined => {
  if (value === "off") return value;
  return value === "television" || value === "radio" ? BROADCAST : undefined;
};

const VOICE_CHOICES: VoiceChoice[] = ["ask", "wifi", "yes", "no"];

export const CHANNELS: Option<AudioChannel>[] = [
  { value: "booth", label: "Commentary" },
  { value: "crowd", label: "Crowd" },
  { value: "effects", label: "Field sounds" },
  { value: "music", label: "Stadium music" },
  { value: "pa", label: "Stadium announcer" },
];

export const DEFAULT_BROADCAST_SETTINGS: BroadcastSettings = {
  watching: "tv",
  announcers: {},
  seat: null,
  eyes: null,
  pacing: "realistic",
  camera: "auto",
  replays: true,
  quality: "auto",
  renderScale: 100,
  showFps: false,
  timeOfDay: "day",
  commentary: BROADCAST,
  studioVoices: "ask",
  captions: true,
  captionSize: "standard",
  motion: "device",
  shortcuts: true,
  sound: 1,
  soundOff: false,
  volumes: { booth: 1, crowd: 0.7, effects: 0.8, music: 0.6, pa: 0.6 },
  muted: { booth: false, crowd: false, effects: false, music: false, pa: false },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const pick = <T>(options: Option<T>[], value: unknown, fallback: T): T =>
  options.find((option) => option.value === value)?.value ?? fallback;

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

const isLevel = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= 1;

const seatOf = (value: unknown): SeatChoice | null => {
  if (!isRecord(value)) return null;
  const { section, row, place } = value;
  if (!Number.isInteger(section) || (section as number) < 0 || !isLevel(row) || !isLevel(place))
    return null;
  return { section: section as number, row, place };
};

const eyesOf = (value: unknown): EyesChoice | null => {
  if (!isRecord(value)) return null;
  const { kind, role, team, id } = value;
  if (kind === "role" && isEyesRole(role)) return { kind, role };
  if (kind === "player" && (team === 0 || team === 1) && typeof id === "string")
    return { kind, team, id };
  return null;
};

/** Replaces anything missing or invalid with its default, so old or edited storage is safe. */
export const sanitizeBroadcastSettings = (raw: unknown): BroadcastSettings => {
  const source = isRecord(raw) ? raw : {};
  const volumes = isRecord(source.volumes) ? source.volumes : {};
  const muted = isRecord(source.muted) ? source.muted : {};
  const defaults = DEFAULT_BROADCAST_SETTINGS;
  const result: BroadcastSettings = {
    watching: pick(WATCH_OPTIONS, source.watching, defaults.watching),
    announcers: {},
    seat: seatOf(source.seat),
    eyes: eyesOf(source.eyes),
    pacing: pick(PACING_OPTIONS, source.pacing, defaults.pacing),
    camera: pick(CAMERA_OPTIONS, source.camera, defaults.camera),
    replays: flag(source.replays, defaults.replays),
    quality: pick(QUALITY_OPTIONS, source.quality, defaults.quality),
    renderScale: pick(RESOLUTION_OPTIONS, source.renderScale, defaults.renderScale),
    showFps: flag(source.showFps, defaults.showFps),
    timeOfDay: isTimeOfDay(source.timeOfDay) ? source.timeOfDay : defaults.timeOfDay,
    commentary: BROADCAST,
    studioVoices:
      VOICE_CHOICES.find((choice) => choice === source.studioVoices) ?? defaults.studioVoices,
    captions: flag(source.captions, defaults.captions),
    captionSize: pick(CAPTION_SIZES, source.captionSize, defaults.captionSize),
    motion: pick(MOTION_OPTIONS, source.motion, defaults.motion),
    shortcuts: flag(source.shortcuts, defaults.shortcuts),
    sound: isLevel(source.sound) ? source.sound : defaults.sound,
    soundOff: flag(source.soundOff, defaults.soundOff),
    volumes: { ...defaults.volumes },
    muted: { ...defaults.muted },
  };
  for (const { value: channel } of CHANNELS) {
    const volume = volumes[channel];
    if (isLevel(volume)) result.volumes[channel] = volume;
    result.muted[channel] = flag(muted[channel], defaults.muted[channel]);
  }
  if (source.independentMusic === true) result.independentMusic = true;
  const announcers = isRecord(source.announcers) ? source.announcers : {};
  for (const { value: way } of WATCH_OPTIONS) {
    const known = legacyAnnouncers(announcers[way]);
    if (known) result.announcers[way] = known;
  }
  if (source.radioDisplay === "audio" || source.radioDisplay === "field")
    result.radioDisplay = source.radioDisplay;
  if (source.lastTV === "tv" || source.lastTV === "seat" || source.lastTV === "eyes")
    result.lastTV = source.lastTV;
  if (
    source.quietView === result.watching &&
    result.muted.booth &&
    result.announcers[result.watching] === "off"
  )
    result.quietView = result.watching;
  if (result.watching !== "radio" && typeof source.radioMute === "boolean")
    result.radioMute = source.radioMute;
  return result;
};

/** A channel's own level. Choices go by this one: turning everything down switches nobody off. */
export const channelVolume = (settings: BroadcastSettings, channel: AudioChannel): number =>
  settings.muted[channel] ? 0 : settings.volumes[channel];

/** The level over everything, the alert chime included. */
export const overallVolume = ({ sound, soundOff }: BroadcastSettings): number =>
  soundOff ? 0 : sound;

/** What the mixer should play for a channel right now. */
export const effectiveVolume = (settings: BroadcastSettings, channel: AudioChannel): number =>
  channelVolume(settings, channel) * overallVolume(settings);

/** The game says when it is played. The setting is left for games saved before they had a time. */
export const timeOfDayOf = (
  game: { timeOfDay?: TimeOfDay },
  settings: Pick<BroadcastSettings, "timeOfDay">,
): TimeOfDay => game.timeOfDay ?? settings.timeOfDay;

/** "Off" is the commentary channel muted, so this and the volume control always agree. */
export const announcerChoice = (settings: BroadcastSettings): AnnouncerChoice =>
  channelVolume(settings, "booth") === 0 ? "off" : BROADCAST;

/** Inside the ballpark, where there are no television graphics, cameras or replays by themselves. */
export const isInPark = (watching: Watching): boolean => watching === "seat" || watching === "eyes";

/**
 * Whether the big screen's shows are heard as well as seen: only in the park, and only when no
 * announcers are talking through the break.
 */
export const hearsShows = (settings: BroadcastSettings): boolean =>
  isInPark(settings.watching) && channelVolume(settings, "booth") === 0;

/**
 * Whether the game goes on as sound while nobody can see it: with announcers on television or on
 * the radio, as long as their voice may speak behind another app. Browsers silence the device's own
 * voice there, and at Instant pace nobody speaks at all. The radio alone also goes on without
 * announcers, with the sound of the park; a seat in the park is for looking. With all sound off
 * there is nothing to go on as.
 */
export const goesOnUnseen = (settings: BroadcastSettings, voice: VoiceEngineKind): boolean => {
  const { watching, pacing } = settings;
  if (isInPark(watching) || pacing === "instant" || overallVolume(settings) === 0) return false;
  if (announcerChoice(settings) === "off") return watching === "radio";
  return voice !== "device" && voice !== "silent";
};

/** The user explicitly chose an announcer. Only this action may restore a zero level. */
export const chooseAnnouncers = (
  settings: BroadcastSettings,
  choice: AnnouncerChoice,
): Partial<BroadcastSettings> => {
  const muted = { ...settings.muted, booth: choice === "off" };
  // Off mutes the live booth without replacing its last voice. Only clear a
  // view's automatic mute marker when one exists.
  if (choice === "off") return settings.quietView ? { muted, quietView: undefined } : { muted };
  const announcers = { ...settings.announcers, [settings.watching]: BROADCAST };
  const selected = { muted, announcers, quietView: undefined };
  const { volumes } = settings;
  const booth = volumes.booth || DEFAULT_BROADCAST_SETTINGS.volumes.booth;
  return { ...selected, commentary: BROADCAST, volumes: { ...volumes, booth } };
};

/** A seat can start quiet without mistaking a viewer's own mute for that default. */
export const chooseWatching = (
  settings: BroadcastSettings,
  watching: Watching,
): Partial<BroadcastSettings> => {
  if (watching === settings.watching) return {};
  const { muted, announcers, watching: previous } = settings;
  const choice = legacyAnnouncers(announcers[watching]) ?? (isInPark(watching) ? "off" : BROADCAST);
  const keepMute = muted.booth && settings.quietView !== previous;
  const leaving = muted.booth && announcers[previous] === "off" ? "off" : BROADCAST;
  const radioMute = watching === "radio" ? settings.radioMute : undefined;
  const booth = radioMute ?? (keepMute || choice === "off");
  return {
    watching,
    announcers: { ...announcers, [previous]: leaving, [watching]: choice },
    commentary: BROADCAST,
    muted: { ...muted, booth },
    quietView:
      booth && !keepMute && choice === "off" && radioMute === undefined ? watching : undefined,
    ...(watching === "radio" && { radioMute: undefined }),
  };
};

/** Resolve stored preferences without rewriting a saved choice on a device with no WebGL. */
export const presentationFor = (
  view: GameView,
  settings: Pick<BroadcastSettings, "watching">,
  unavailableReason: string | null = null,
): Presentation => {
  if (view === "classic") return "field";
  if (settings.watching === "radio") return "audio";
  return unavailableReason === null ? "tv" : "field";
};

/** Called for a deliberate picture change. Radio with or without the field shares one mix. */
export const choosePresentation = (
  settings: BroadcastSettings,
  target: Presentation,
): { view: GameView; patch: Partial<BroadcastSettings> } => {
  if (target === "tv") {
    const patch: Partial<BroadcastSettings> =
      settings.watching === "radio"
        ? {
            ...chooseWatching(settings, settings.lastTV ?? "tv"),
            radioDisplay: settings.radioDisplay ?? "audio",
          }
        : {};
    return { view: "broadcast", patch };
  }
  return {
    view: target === "field" ? "classic" : "broadcast",
    patch: {
      ...chooseWatching(settings, "radio"),
      ...(settings.watching !== "radio" && { lastTV: settings.watching }),
      radioDisplay: target,
    },
  };
};

/** Legacy Classic and automatic fallbacks get the Radio mix without a storage write. */
export const settingsForPresentation = (
  settings: BroadcastSettings,
  target: Presentation,
): BroadcastSettings => {
  const onRadio = settings.watching === "radio";
  if (target === "tv" ? !onRadio : onRadio) return settings;
  return { ...settings, ...choosePresentation(settings, target).patch };
};

/** Keeps edits to a derived Radio view from replacing the saved TV or park preferences. */
export const settingsPatchForPresentation = (
  stored: BroadcastSettings,
  target: Presentation,
  patch: Partial<BroadcastSettings>,
): Partial<BroadcastSettings> => {
  const presented = settingsForPresentation(stored, target);
  if (presented === stored) return patch;

  const result = { ...patch };
  delete result.watching;
  delete result.lastTV;
  delete result.radioDisplay;
  delete result.quietView;
  delete result.radioMute;

  if (patch.announcers) {
    const changed: Partial<BroadcastSettings["announcers"]> = {};
    for (const { value: way } of WATCH_OPTIONS) {
      if (way in patch.announcers && patch.announcers[way] !== presented.announcers[way])
        changed[way] = patch.announcers[way];
    }
    if (Object.keys(changed).length > 0) result.announcers = { ...stored.announcers, ...changed };
    else delete result.announcers;
  }

  if (patch.commentary !== undefined) {
    // Explicitly choosing the booth in a derived field view also has to survive
    // reload when the inherited voice was already BlipIt Broadcast.
    if (patch.commentary !== presented.commentary || patch.announcers?.radio === BROADCAST) {
      result.announcers = {
        ...stored.announcers,
        ...result.announcers,
        radio: BROADCAST,
      };
    }
    delete result.commentary;
  }

  if (patch.muted) {
    const changed: Partial<BroadcastSettings["muted"]> = {};
    for (const { value: channel } of CHANNELS) {
      if (channel === "booth" && patch.muted.booth !== presented.muted.booth)
        result.radioMute = patch.muted.booth;
      else if (channel !== "booth" && patch.muted[channel] !== presented.muted[channel])
        changed[channel] = patch.muted[channel];
    }
    if (Object.keys(changed).length > 0) result.muted = { ...stored.muted, ...changed };
    else delete result.muted;
  }

  if (patch.volumes) {
    const changed: Partial<BroadcastSettings["volumes"]> = {};
    for (const { value: channel } of CHANNELS) {
      if (patch.volumes[channel] !== presented.volumes[channel])
        changed[channel] = patch.volumes[channel];
    }
    if (Object.keys(changed).length > 0) result.volumes = { ...stored.volumes, ...changed };
    else delete result.volumes;
  }

  return result;
};

export const nextCamera = (camera: CameraChoice): CameraChoice => {
  const index = CAMERA_OPTIONS.findIndex((option) => option.value === camera);
  return CAMERA_OPTIONS[(index + 1) % CAMERA_OPTIONS.length].value;
};

export const BROADCAST_SETTINGS_KEY = "broadcastSettings";

const settingsWithLegacySpeed = (raw: Partial<BroadcastSettings> | null, speed: number) => {
  const settings = sanitizeBroadcastSettings(raw);
  if (!raw?.pacing) {
    const index = SPEED_STEPS.findIndex((value) => value === speed);
    if (index >= 0) settings.pacing = PACING_OPTIONS[index].value;
  }
  return settings;
};

/** Persisted preferences plus a patch-style setter. */
export const useBroadcastSettings = (): [
  BroadcastSettings,
  (patch: Partial<BroadcastSettings>) => void,
] => {
  const [stored, setStored] = useLocalStorage<Partial<BroadcastSettings> | null>(
    BROADCAST_SETTINGS_KEY,
    null,
  );
  const [legacySpeed] = useLocalStorage<number>("speed", SPEED_SLOW);
  const settings = React.useMemo(
    () => forDevice(settingsWithLegacySpeed(stored, legacySpeed)),
    [stored, legacySpeed],
  );
  const update = React.useCallback(
    (patch: Partial<BroadcastSettings>) =>
      setStored((previous) => ({
        ...forDevice(settingsWithLegacySpeed(previous, legacySpeed)),
        ...patch,
      })),
    [legacySpeed, setStored],
  );
  return [settings, update];
};
