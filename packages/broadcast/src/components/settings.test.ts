import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  announcerChoice,
  type BroadcastSettings,
  CAMERA_OPTIONS,
  chooseAnnouncers,
  choosePresentation,
  chooseWatching,
  DEFAULT_BROADCAST_SETTINGS,
  effectiveVolume,
  nextCamera,
  playsAsRadio,
  type Presentation,
  presentationFor,
  sanitizeBroadcastSettings,
  settingsForPresentation,
  settingsPatchForPresentation,
  timeOfDayOf,
  useBroadcastSettings,
} from "./settings";

describe("broadcast settings", () => {
  beforeEach(() => localStorage.clear());

  it("starts with TV captions and preserves a saved choice to turn them off", () => {
    expect(sanitizeBroadcastSettings(undefined)).toMatchObject({ watching: "tv", captions: true });
    expect(sanitizeBroadcastSettings({ captions: false, watching: "radio" })).toMatchObject({
      watching: "radio",
      captions: false,
    });
  });
  it.each([null, "text", 4, [], { pacing: "warp", volumes: 3, muted: null }])(
    "falls back to defaults for %j",
    (raw) => expect(sanitizeBroadcastSettings(raw)).toEqual(DEFAULT_BROADCAST_SETTINGS),
  );

  it("never plays a game at another time than its own", () => {
    for (const timeOfDay of ["day", "sunset", "night"] as const)
      expect(timeOfDayOf({ timeOfDay: "sunset" }, { timeOfDay })).toBe("sunset");
    // Only an exhibition game saved before games had a time.
    expect(timeOfDayOf({}, { timeOfDay: "night" })).toBe("night");
  });

  it("keeps valid values beside invalid ones", () => {
    const clean = sanitizeBroadcastSettings({
      camera: "wide",
      captions: true,
      volumes: { crowd: 0, music: 9, booth: "loud" },
      muted: { pa: true },
    });
    expect(clean).toMatchObject({ camera: "wide", captions: true, pacing: "realistic" });
    expect(clean.volumes).toEqual({ ...DEFAULT_BROADCAST_SETTINGS.volumes, crowd: 0 });
    expect(effectiveVolume(clean, "pa")).toBe(0);
    expect(effectiveVolume(clean, "music")).toBe(0.6);
  });

  it("keeps a seat that makes sense and forgets one that does not", () => {
    const seat = { section: 4, row: 0.5, place: 1 };
    expect(sanitizeBroadcastSettings({ watching: "seat", seat })).toMatchObject({
      watching: "seat",
      seat,
    });
    for (const broken of [{ ...seat, row: 7 }, { ...seat, section: 1.5 }, { section: 4 }, "front"])
      expect(sanitizeBroadcastSettings({ seat: broken }).seat).toBeNull();
  });

  it("cycles through every camera", () => {
    let camera = CAMERA_OPTIONS[0].value;
    const seen = CAMERA_OPTIONS.map(() => (camera = nextCamera(camera)));
    expect(new Set(seen).size).toBe(CAMERA_OPTIONS.length);
    expect(camera).toBe(CAMERA_OPTIONS[0].value);
  });

  it("persists patches without touching Classic's speed", () => {
    localStorage.setItem("speed", "150");
    const first = renderHook(() => useBroadcastSettings());
    act(() => first.result.current[1]({ pacing: "fast" }));
    first.unmount();
    const { result } = renderHook(() => useBroadcastSettings());
    expect(result.current[0].pacing).toBe("fast");
    expect(localStorage.getItem("speed")).toBe("150");
  });

  it("goes on unseen only for radio with a voice that may speak in the background", () => {
    const radio: BroadcastSettings = { ...DEFAULT_BROADCAST_SETTINGS, commentary: "radio" };
    expect(playsAsRadio(radio, "neural")).toBe(true);
    expect(playsAsRadio(radio, "device")).toBe(false);
    expect(playsAsRadio(radio, "silent")).toBe(false);
    expect(playsAsRadio({ ...radio, pacing: "instant" }, "neural")).toBe(false);
    expect(playsAsRadio(DEFAULT_BROADCAST_SETTINGS, "neural")).toBe(false);
    const off = { ...radio, ...chooseAnnouncers(radio, "off") };
    expect(playsAsRadio(off, "neural")).toBe(false);
  });

  it("goes on behind another app on the radio, whoever talks, but never from a seat", () => {
    const radio = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const };
    expect(playsAsRadio(radio, "neural")).toBe(true);
    expect(playsAsRadio(radio, "device")).toBe(false);
    const parkOnly = { ...radio, ...chooseAnnouncers(radio, "off") };
    expect(playsAsRadio(parkOnly, "silent")).toBe(true);
    const seat = { ...radio, commentary: "radio" as const, watching: "seat" as const };
    expect(playsAsRadio(seat, "neural")).toBe(false);
  });
});

describe("picture and booth preferences", () => {
  const change = (s: BroadcastSettings, target: Presentation) => ({
    ...s,
    ...choosePresentation(s, target).patch,
  });
  const start = sanitizeBroadcastSettings({
    commentary: "radio",
    captions: false,
    muted: { music: true },
    volumes: { booth: 0.37, crowd: 0.44 },
    seat: { section: 3, row: 0.42, place: 0.56 },
    camera: "wide",
    pacing: "fast",
  });

  it("reads old preferences without treating Radio commentary as the Radio screen", () => {
    for (const watching of ["tv", "seat", "eyes", "radio"] as const) {
      const s = { ...start, watching };
      expect(presentationFor("classic", s)).toBe("field");
      expect(presentationFor("broadcast", s)).toBe(watching === "radio" ? "audio" : "tv");
      expect(presentationFor("broadcast", s, "No WebGL")).toBe(
        watching === "radio" ? "audio" : "field",
      );
    }
    expect(
      sanitizeBroadcastSettings({ radioDisplay: "tv", lastTV: "radio", quietView: "tv" }),
    ).toEqual(DEFAULT_BROADCAST_SETTINGS);
  });

  it("remembers the previous viewpoint and audio-only display even across reload", () => {
    const saved = sanitizeBroadcastSettings({
      ...start,
      watching: "radio",
      commentary: "television",
    });
    const tv = change(saved, "tv");
    expect(tv).toMatchObject({ watching: "tv", radioDisplay: "audio" });
    const eyes = { ...tv, ...chooseWatching(tv, "eyes") };
    const radio = change(eyes, "audio");
    expect(radio).toMatchObject({
      watching: "radio",
      commentary: "television",
      lastTV: "eyes",
      radioDisplay: "audio",
    });
    const resume = sanitizeBroadcastSettings(JSON.parse(JSON.stringify(radio)));
    expect(change(resume, "tv")).toMatchObject({
      watching: "eyes",
      seat: start.seat,
      camera: "wide",
      pacing: "fast",
      captions: false,
    });
    expect(change(resume, "field")).toEqual({ ...resume, radioDisplay: "field" });
  });

  it.each([
    { booth: 0, mute: false },
    { booth: 0.37, mute: true },
    { booth: 0, mute: true },
  ])(
    "never restores sound on a picture change with volume $booth and mute $mute",
    ({ booth, mute }) => {
      const s = sanitizeBroadcastSettings({
        ...start,
        volumes: { ...start.volumes, booth },
        muted: { ...start.muted, booth: mute },
        announcers: { seat: "television", tv: "radio", radio: "radio" },
      });
      let live = s;
      for (const watching of ["seat", "eyes", "radio", "tv"] as const) {
        live = sanitizeBroadcastSettings({ ...live, ...chooseWatching(live, watching) });
        expect(effectiveVolume(live, "booth")).toBe(0);
        expect(live.volumes).toEqual(s.volumes);
        expect(live.muted.music).toBe(true);
      }
      expect(live.muted.booth).toBe(mute);
      expect(live.commentary).toBe("radio");
      const sound = { ...live, ...chooseAnnouncers(live, "radio") };
      expect(effectiveVolume(sound, "booth")).toBe(booth || 1);
    },
  );

  it("resumes the previous sound only after automatic park silence", () => {
    const seat = sanitizeBroadcastSettings({ ...start, ...chooseWatching(start, "seat") });
    expect(announcerChoice(seat)).toBe("off");
    const eyes = sanitizeBroadcastSettings({ ...seat, ...chooseWatching(seat, "eyes") });
    const tv = { ...eyes, ...chooseWatching(eyes, "tv") };
    expect(announcerChoice(tv)).toBe("radio");
    expect(effectiveVolume(tv, "booth")).toBe(0.37);
    const quiet = { ...eyes, ...chooseAnnouncers(eyes, "off") };
    expect(announcerChoice(change(quiet, "field"))).toBe("off");
    const legacy = sanitizeBroadcastSettings({ ...seat, quietView: undefined });
    expect(announcerChoice(change(legacy, "audio"))).toBe("off");
  });

  it("derives the field mix from stored preferences without changing playback or writing", () => {
    const original = {
      ...start,
      watching: "seat" as const,
      announcers: { radio: "television" as const },
    };
    const saved = JSON.stringify(original);
    const active = settingsForPresentation(original, "field");
    expect(JSON.stringify(original)).toBe(saved);
    expect(active).toMatchObject({
      watching: "radio",
      commentary: "television",
      pacing: "fast",
      volumes: start.volumes,
    });
    const silent = settingsForPresentation({ ...original, announcers: { radio: "off" } }, "field");
    expect(announcerChoice(silent)).toBe("off");
    expect(settingsForPresentation(original, "tv")).toBe(original);
  });

  it("applies field-view edits without replacing stored seat and TV preferences", () => {
    const stored = sanitizeBroadcastSettings({
      ...start,
      watching: "seat",
      commentary: "radio",
      announcers: { seat: "off", tv: "radio", radio: "radio" },
      muted: { ...start.muted, booth: true },
      quietView: "seat",
    });
    const presented = settingsForPresentation(stored, "field");
    const patch = {
      ...presented,
      ...chooseAnnouncers(presented, "television"),
      muted: { ...presented.muted, crowd: true },
      volumes: { ...presented.volumes, crowd: 0.2 },
    };
    const safePatch = settingsPatchForPresentation(stored, "field", patch);
    const updated = { ...stored, ...safePatch };

    expect(updated).toMatchObject({
      watching: "seat",
      commentary: "radio",
      announcers: { seat: "off", tv: "radio", radio: "television" },
      muted: { booth: true, crowd: true },
      volumes: { booth: 0.37, crowd: 0.2 },
      quietView: "seat",
      seat: stored.seat,
    });
  });

  it("leaves already-stored Radio patches alone", () => {
    const radio = { ...start, watching: "radio" as const };
    const patch = { commentary: "television" as const, muted: radio.muted };
    expect(settingsPatchForPresentation(radio, "field", patch)).toBe(patch);
  });
});
