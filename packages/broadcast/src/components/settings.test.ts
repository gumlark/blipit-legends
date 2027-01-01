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
  goesOnUnseen,
  nextCamera,
  type Presentation,
  presentationFor,
  qualityOptions,
  sanitizeBroadcastSettings,
  settingsForPresentation,
  settingsPatchForPresentation,
  timeOfDayOf,
  useBroadcastSettings,
} from "./settings";

describe("broadcast settings", () => {
  beforeEach(() => localStorage.clear());

  it.each([
    ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X)"],
    ["iPad", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"],
    ["iPhone in an app that hides it", "SomeApp/1.0"],
  ])("takes Ultra, and the resolution chosen for it, off an %s", (_, apple) => {
    const ultra = { quality: "ultra", renderScale: 125, captions: false };
    const open = (touch: boolean, userAgent = "Mozilla/5.0 (Linux; Android 16; Pixel 9)") => {
      vi.stubGlobal("navigator", { ...navigator, userAgent });
      vi.stubGlobal("CSS", { supports: () => userAgent === apple });
      localStorage.setItem("broadcastSettings", JSON.stringify(ultra));
      vi.stubGlobal("matchMedia", () => ({ matches: touch }));
      return renderHook(useBroadcastSettings).result.current[0];
    };
    expect(open(false)).toMatchObject(ultra);
    expect(qualityOptions().map(({ value }) => value)).toContain("ultra");
    // Android phones and tablets keep it, as their player's own choice.
    expect(open(true)).toMatchObject(ultra);
    expect(qualityOptions().map(({ value }) => value)).toContain("ultra");
    expect(open(true, apple)).toMatchObject({ quality: "auto", renderScale: 100, captions: false });
    expect(qualityOptions().map(({ value }) => value)).toEqual(["auto", "low", "medium", "high"]);
    ultra.renderScale = 75;
    expect(open(true, apple)).toMatchObject({ quality: "auto", renderScale: 75 });
    vi.unstubAllGlobals();
  });

  it("keeps the preset when older or invalid settings have no usable 3D resolution", () => {
    for (const renderScale of [undefined, null, "75", 0, 101, Infinity, -50]) {
      expect(sanitizeBroadcastSettings({ quality: "low", renderScale })).toMatchObject({
        quality: "low",
        renderScale: 100,
      });
    }
  });

  it("persists resolution separately from graphics quality and the view", () => {
    const first = renderHook(useBroadcastSettings);
    for (const renderScale of [125, 100, 50, 75] as const) {
      act(() => first.result.current[1]({ renderScale }));
      expect(first.result.current[0].renderScale).toBe(renderScale);
    }
    act(() => first.result.current[1]({ quality: "high", watching: "radio" }));
    first.unmount();
    const next = renderHook(useBroadcastSettings);
    expect(next.result.current[0]).toMatchObject({
      quality: "high",
      watching: "radio",
      renderScale: 75,
    });
  });

  it("keeps the FPS preference in this browser and ignores invalid values", () => {
    expect(sanitizeBroadcastSettings(null).showFps).toBe(false);
    expect(sanitizeBroadcastSettings({ showFps: "true" }).showFps).toBe(false);
    const first = renderHook(useBroadcastSettings);
    act(() => first.result.current[1]({ showFps: true }));
    first.unmount();
    const next = renderHook(useBroadcastSettings);
    expect(next.result.current[0].showFps).toBe(true);
    act(() => next.result.current[1]({ showFps: false }));
    next.unmount();
    expect(renderHook(useBroadcastSettings).result.current[0].showFps).toBe(false);
  });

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

  it.each(["television", "radio"])(
    "maps saved %s commentary to BlipIt Broadcast in every view without changing the mix",
    (commentary) => {
      for (const watching of ["tv", "radio"] as const) {
        const old = {
          watching,
          commentary,
          radioDisplay: "field",
          lastTV: "eyes",
          captions: false,
          announcers: { tv: commentary, radio: commentary, seat: "off", eyes: "television" },
        };
        const migrated = sanitizeBroadcastSettings(old);
        expect(migrated).toMatchObject({
          watching,
          commentary: "radio",
          radioDisplay: "field",
          lastTV: "eyes",
          captions: false,
          announcers: { tv: "radio", radio: "radio", seat: "off", eyes: "radio" },
        });
        expect(announcerChoice(migrated)).toBe("radio");
        for (const silence of [{ muted: { booth: true } }, { volumes: { booth: 0 } }]) {
          const quiet = sanitizeBroadcastSettings({ ...old, ...silence });
          expect(announcerChoice(quiet)).toBe("off");
          expect(
            announcerChoice({
              ...quiet,
              ...chooseWatching(quiet, watching === "tv" ? "radio" : "tv"),
            }),
          ).toBe("off");
        }
      }
    },
  );

  it.each(["television", "radio"] as const)(
    "goes on unseen on TV with the %s announcers, if their voice may speak in the background",
    (commentary) => {
      const tv: BroadcastSettings = { ...DEFAULT_BROADCAST_SETTINGS, commentary };
      expect(tv.watching).toBe("tv");
      expect(goesOnUnseen(tv, "neural")).toBe(true);
      expect(goesOnUnseen(tv, "device")).toBe(false);
      expect(goesOnUnseen(tv, "silent")).toBe(false);
      expect(goesOnUnseen({ ...tv, pacing: "instant" }, "neural")).toBe(false);
      const off = { ...tv, ...chooseAnnouncers(tv, "off") };
      expect(goesOnUnseen(off, "neural")).toBe(false);
    },
  );

  it("goes on behind another app on the radio, whoever talks, but never from a seat", () => {
    const radio = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const };
    expect(goesOnUnseen(radio, "neural")).toBe(true);
    expect(goesOnUnseen(radio, "device")).toBe(false);
    const parkOnly = { ...radio, ...chooseAnnouncers(radio, "off") };
    expect(goesOnUnseen(parkOnly, "silent")).toBe(true);
    const seat = { ...radio, commentary: "radio" as const, watching: "seat" as const };
    expect(goesOnUnseen(seat, "neural")).toBe(false);
  });

  it("turns all sound down without switching any channel or announcer off", () => {
    const half = { ...DEFAULT_BROADCAST_SETTINGS, sound: 0.5 };
    expect(effectiveVolume(half, "crowd")).toBeCloseTo(0.35);
    const off = { ...half, soundOff: true };
    expect(effectiveVolume(off, "booth")).toBe(0);
    expect(announcerChoice(off)).toBe("radio");
    expect(goesOnUnseen({ ...off, watching: "radio" }, "recorded")).toBe(false);
  });

  it("starts older settings at full sound, and invalid ones too", () => {
    for (const saved of [{}, { sound: 7, soundOff: "yes" }])
      expect(sanitizeBroadcastSettings(saved)).toMatchObject({ sound: 1, soundOff: false });
    expect(sanitizeBroadcastSettings({ sound: 0.2, soundOff: true })).toMatchObject({
      sound: 0.2,
      soundOff: true,
    });
  });

  it("keeps a viewer's own mute through a seat, and lifts the seat's own quiet", () => {
    const there = (from: BroadcastSettings) => ({ ...from, ...chooseWatching(from, "seat") });
    const back = (from: BroadcastSettings) => ({ ...from, ...chooseWatching(from, "tv") });
    const muted = {
      ...DEFAULT_BROADCAST_SETTINGS,
      muted: { ...DEFAULT_BROADCAST_SETTINGS.muted, booth: true },
    };
    expect(announcerChoice(there(muted))).toBe("off");
    expect(announcerChoice(back(there(muted)))).toBe("off");
    expect(announcerChoice(there(DEFAULT_BROADCAST_SETTINGS))).toBe("off");
    expect(announcerChoice(back(there(DEFAULT_BROADCAST_SETTINGS)))).toBe("radio");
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
      commentary: "radio",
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
      commentary: "radio",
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
      ...chooseAnnouncers(presented, "radio"),
      muted: { ...presented.muted, crowd: true },
      volumes: { ...presented.volumes, crowd: 0.2 },
    };
    const safePatch = settingsPatchForPresentation(stored, "field", patch);
    const updated = { ...stored, ...safePatch };

    expect(updated).toMatchObject({
      watching: "seat",
      commentary: "radio",
      announcers: { seat: "off", tv: "radio", radio: "radio" },
      muted: { booth: true, crowd: true },
      volumes: { booth: 0.37, crowd: 0.2 },
      quietView: "seat",
      seat: stored.seat,
    });
  });

  it.each(["seat", "eyes"] as const)(
    "keeps explicit field Radio mute and unmute separate from automatic %s silence",
    (watching) => {
      const parked = sanitizeBroadcastSettings({ ...start, ...chooseWatching(start, watching) });
      expect(parked.quietView).toBe(watching);
      let stored = parked;
      const edit = (patch: Partial<BroadcastSettings>) => {
        stored = sanitizeBroadcastSettings({
          ...stored,
          ...settingsPatchForPresentation(stored, "field", patch),
        });
      };

      let field = settingsForPresentation(stored, "field");
      expect(announcerChoice(field)).toBe("radio");
      edit(chooseAnnouncers(field, "off"));
      field = settingsForPresentation(stored, "field");
      expect(announcerChoice(field)).toBe("off");
      expect(stored).toMatchObject({
        watching,
        quietView: watching,
        radioMute: true,
        muted: { booth: true },
        announcers: { [watching]: "off" },
      });
      expect(announcerChoice(change(stored, "audio"))).toBe("off");
      expect(announcerChoice(change(stored, "tv"))).toBe("off");
      expect(announcerChoice({ ...stored, ...chooseWatching(stored, "tv") })).toBe("radio");

      edit({ muted: { ...field.muted, booth: false } });
      field = settingsForPresentation(stored, "field");
      expect(announcerChoice(field)).toBe("radio");
      expect(stored).toMatchObject({
        quietView: watching,
        radioMute: false,
        muted: { booth: true },
        announcers: { [watching]: "off" },
      });
      expect(announcerChoice(change(stored, "audio"))).toBe("radio");
      expect(announcerChoice(change(stored, "tv"))).toBe("off");
      expect(announcerChoice({ ...stored, ...chooseWatching(stored, "tv") })).toBe("radio");
    },
  );

  it("keeps a field Radio unmute when the saved view was explicitly muted", () => {
    const stored = sanitizeBroadcastSettings({
      ...start,
      watching: "eyes",
      announcers: { eyes: "television", radio: "television" },
      muted: { ...start.muted, booth: true },
    });
    const field = settingsForPresentation(stored, "field");
    const updated = sanitizeBroadcastSettings({
      ...stored,
      ...settingsPatchForPresentation(stored, "field", chooseAnnouncers(field, "radio")),
    });
    expect(updated).toMatchObject({
      watching: "eyes",
      radioMute: false,
      muted: { booth: true },
      announcers: { eyes: "radio", radio: "radio" },
    });
    expect(announcerChoice(settingsForPresentation(updated, "field"))).toBe("radio");
    expect(announcerChoice(change(updated, "audio"))).toBe("radio");
    expect(announcerChoice(change(updated, "tv"))).toBe("off");
  });

  it("persists BlipIt Broadcast through field mute and reload without changing the park", () => {
    const stored = sanitizeBroadcastSettings({ ...start, ...chooseWatching(start, "seat") });
    const hook = renderHook(() => useBroadcastSettings());
    act(() => hook.result.current[1](stored));
    const edit = (patch: Partial<BroadcastSettings>) =>
      act(() =>
        hook.result.current[1](
          settingsPatchForPresentation(hook.result.current[0], "field", patch),
        ),
      );
    let field = settingsForPresentation(hook.result.current[0], "field");
    edit(chooseAnnouncers(field, "radio"));
    field = settingsForPresentation(hook.result.current[0], "field");
    edit(chooseAnnouncers(field, "off"));
    hook.unmount();

    const reloaded = renderHook(() => useBroadcastSettings());
    field = settingsForPresentation(reloaded.result.current[0], "field");
    expect(announcerChoice(field)).toBe("off");
    expect(reloaded.result.current[0]).toMatchObject({
      quietView: "seat",
      radioMute: true,
      announcers: { seat: "off", radio: "radio" },
    });
    act(() =>
      reloaded.result.current[1](
        settingsPatchForPresentation(reloaded.result.current[0], "field", {
          muted: { ...field.muted, booth: false, crowd: true },
        }),
      ),
    );
    expect(announcerChoice(settingsForPresentation(reloaded.result.current[0], "field"))).toBe(
      "radio",
    );
    expect(reloaded.result.current[0]).toMatchObject({
      quietView: "seat",
      radioMute: false,
      muted: { booth: true, crowd: true },
      announcers: { seat: "off", radio: "radio" },
    });
  });

  it("loads old and invalid Radio mute preferences without changing other settings", () => {
    const legacy = sanitizeBroadcastSettings({
      ...start,
      watching: "seat",
      announcers: { seat: "off", radio: "television" },
      muted: { ...start.muted, booth: true },
      quietView: "seat",
    });
    expect(legacy.radioMute).toBeUndefined();
    expect(announcerChoice(settingsForPresentation(legacy, "field"))).toBe("radio");
    for (const radioMute of [null, "true", 1]) {
      expect(sanitizeBroadcastSettings({ ...legacy, radioMute })).toEqual(legacy);
    }
    const saved = sanitizeBroadcastSettings(
      JSON.parse(JSON.stringify({ ...legacy, radioMute: true })),
    );
    expect(announcerChoice(settingsForPresentation(saved, "field"))).toBe("off");
    expect(saved).toMatchObject({
      seat: start.seat,
      camera: "wide",
      pacing: "fast",
      volumes: start.volumes,
      announcers: legacy.announcers,
    });
    const radio = sanitizeBroadcastSettings({ ...saved, ...chooseWatching(saved, "radio") });
    expect(radio.radioMute).toBeUndefined();
    const unmuted = { ...radio, ...chooseAnnouncers(radio, "radio") };
    expect(announcerChoice(unmuted)).toBe("radio");
  });

  it("unmutes a legacy Radio Off preference in the field across reload, then mutes again", () => {
    const legacy = sanitizeBroadcastSettings({
      ...start,
      ...chooseWatching(start, "seat"),
      announcers: { seat: "off", tv: "radio", radio: "off" },
    });
    localStorage.setItem("broadcastSettings", JSON.stringify(legacy));
    const hook = renderHook(() => useBroadcastSettings());
    const field = settingsForPresentation(hook.result.current[0], "field");
    expect(announcerChoice(field)).toBe("off");
    act(() =>
      hook.result.current[1](
        settingsPatchForPresentation(hook.result.current[0], "field", {
          muted: { ...field.muted, booth: false },
        }),
      ),
    );
    const audible = settingsForPresentation(hook.result.current[0], "field");
    expect(announcerChoice(audible)).toBe("radio");
    expect(effectiveVolume(audible, "booth")).toBe(0.37);
    hook.unmount();

    const reloaded = renderHook(() => useBroadcastSettings());
    const restored = settingsForPresentation(reloaded.result.current[0], "field");
    expect(announcerChoice(restored)).toBe("radio");
    expect(effectiveVolume(restored, "booth")).toBe(0.37);
    expect(reloaded.result.current[0]).toMatchObject({
      watching: "seat",
      quietView: "seat",
      radioMute: false,
      announcers: legacy.announcers,
      muted: legacy.muted,
    });
    act(() =>
      reloaded.result.current[1](
        settingsPatchForPresentation(reloaded.result.current[0], "field", {
          muted: { ...restored.muted, booth: true },
        }),
      ),
    );
    const muted = settingsForPresentation(reloaded.result.current[0], "field");
    expect(announcerChoice(muted)).toBe("off");
    expect(effectiveVolume(muted, "booth")).toBe(0);
    expect(reloaded.result.current[0].announcers).toEqual(legacy.announcers);
    expect(reloaded.result.current[0].quietView).toBe("seat");
  });

  it("leaves already-stored Radio patches alone", () => {
    const radio = { ...start, watching: "radio" as const };
    const patch = { commentary: "television" as const, muted: radio.muted };
    expect(settingsPatchForPresentation(radio, "field", patch)).toBe(patch);
  });
});
