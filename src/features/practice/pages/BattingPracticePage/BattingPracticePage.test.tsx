import "fake-indexeddb/auto";

import { useBroadcastScene } from "@blipit/broadcast/hooks/useBroadcastScene";
import { HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { theme } from "@shared/theme";
import { getGameMoment } from "@shared/utils/gameMoment";
import { isMenuMusicHeld } from "@shared/utils/menuMusic";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { BattingRound } from "../../utils/battingRound";
import BattingPracticePage from ".";

const sendEvent = vi.hoisted(() => vi.fn());
const playSound = vi.hoisted(() => vi.fn());
const tellReport = vi.hoisted(() => vi.fn<(told: string) => void>());
const sayLine = vi.hoisted(() => vi.fn<(line: object | null) => void>());
const walt = vi.hoisted(() => ({
  ...{ welcome: vi.fn(), welcomesFor: () => 1, swung: vi.fn(), setPaused: vi.fn(), setOn: vi.fn() },
  setCaptions: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock("@shared/utils/analytics", async (load) => ({ ...(await load<object>()), sendEvent }));
// The same pitches in every run.
vi.mock("@shared/utils/rng", async (load) => ({
  ...(await load<object>()),
  generateFreshSeed: () => 7,
}));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));
vi.mock("@blipit/broadcast/support", () => ({
  broadcastSupport: () => null,
  canRun3D: () => true,
}));
vi.mock("@blipit/broadcast/components/UniformModel", () => ({
  default: ({ label, players }: { label: string; players: object[] }) => (
    <p data-testid="batter-in-3d" data-player={JSON.stringify(players)}>
      {label}
    </p>
  ),
}));
vi.mock("@blipit/broadcast/components/BroadcastGate/useSavedLooks", () => {
  const looks = {};
  return { useSavedLooks: () => looks };
});
vi.mock("@blipit/broadcast/hooks/useBroadcastScene", () => ({ useBroadcastScene: vi.fn() }));
vi.mock("@blipit/broadcast/audio", () => ({
  createStadiumAudio: () => ({
    ...{ playSound, unlock: () => Promise.resolve(), dispose: vi.fn(), setVolume: vi.fn() },
    ...{ setExcitement: vi.fn(), setPaused: vi.fn(), playCrowd: vi.fn() },
    ...{ prepareSounds: vi.fn() },
  }),
}));

vi.mock("@blipit/broadcast/booth/practice", () => ({
  ANNOUNCERS: { play_by_play: { first: "Walt" } },
  createPracticeWalt: (options: {
    onTold: (told: string) => void;
    onLine: (line: object | null) => void;
  }) => {
    tellReport.mockImplementation(options.onTold);
    sayLine.mockImplementation(options.onLine);
    return walt;
  },
}));

const scene = {
  prepare: vi.fn(() => false),
  measure: vi.fn(),
  render: vi.fn((_: any) => {}),
  resize: vi.fn(),
  setUpPractice: vi.fn((_: string) => {}),
  setScoreboard: vi.fn((_: any) => {}),
  markPractice: vi.fn(),
  helpHitter: vi.fn((_: unknown) => {}),
  pushNet: vi.fn(),
  fillBasket: vi.fn((_: unknown[]) => {}),
  react: vi.fn(),
  stats: () => ({ quality: "medium" }),
  drawingSize: () => null,
};
const teams = [
  makeTeam({ id: "ct_a", name: "Aces", city: "Alden", roster: rosterOf("ct_a") }),
  makeTeam({ id: "ct_b", name: "Bees", city: "Barton", roster: rosterOf("ct_b") }),
];
const haveTeams = (patch: object = {}) =>
  vi.mocked(useCustomTeams).mockReturnValue({ teams, loading: false, failed: false, ...patch } as never); // prettier-ignore

/** Frames are drawn by hand, so that no test waits for a pitch. */
let frames: FrameRequestCallback[] = [];
let clock = 0;
const play = (seconds: number) =>
  act(() => {
    for (const end = clock + seconds * 1000; clock < end; ) {
      clock += 50;
      frames.splice(0).forEach((frame) => frame(clock));
    }
  });
/** What the big screen says. */
const swings = () =>
  scene.setScoreboard.mock.lastCall![0].practice.totals.find(
    ({ label }: { label: string }) => label === "Swings",
  ).value;

const open = () => {
  const router = createMemoryRouter(
    [
      { path: "/practice/batting", element: <BattingPracticePage /> },
      { path: "*", element: <p>elsewhere</p> },
    ],
    { initialEntries: ["/practice/batting"] },
  );
  render(
    <ThemeProvider theme={theme}>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
};
const start = async () => {
  open();
  fireEvent.click(screen.getByTestId("start-practice"));
  await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
  await waitFor(() => expect(scene.setScoreboard).toHaveBeenCalled());
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  frames = [];
  clock = performance.now();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  haveTeams();
  const ready = { phase: "ready", scene, canvas: document.createElement("canvas") } as never;
  vi.mocked(useBroadcastScene).mockReturnValue(ready);
});

describe("choosing the players", () => {
  it("takes one team and its batter and remembers them", () => {
    open();
    const everybody = () => within(screen.getByTestId("player-side")).getAllByRole("button");
    fireEvent.click(everybody()[3]!);
    const { id, name, batting } = teams[0]!.roster.lineup[3]!;
    expect(screen.getByTestId("batter-in-3d")).toHaveTextContent(`${name} with a bat`);
    expect(everybody()[3]).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("batter-stage")).toHaveTextContent(
      /bats (right|left|both ways), throws (right|left)/,
    );
    expect(screen.getByTestId("practice-ratings")).toHaveTextContent(
      `Contact ${batting!.contact}Power ${batting!.power}`,
    );
    fireEvent.change(screen.getByTestId("practice-level"), { target: { value: "3" } });
    fireEvent.change(screen.getByTestId("practice-climbs"), { target: { value: "stay" } });
    fireEvent.change(screen.getByTestId("practice-throws"), { target: { value: "L" } });
    const saved = JSON.parse(localStorage.getItem("battingPractice")!);
    expect(saved).toMatchObject({
      picked: { teamId: "ct_a", batterId: id },
      ...{ level: 3, climbs: false, throws: "L" },
    });
    fireEvent.change(screen.getByTestId("practice-team"), { target: { value: "ct_b" } });
    expect(everybody()[0]).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("batter-in-3d").dataset.player).toContain('"ct_b:');
  });

  it("goes through the batters with the arrows, round to the first again", () => {
    open();
    const { lineup, bench } = teams[0]!.roster;
    const names = [...lineup, ...(bench ?? [])].map(({ name }) => name);
    const said = () => screen.getByRole("status").textContent;
    // Nothing is read out before somebody else is chosen.
    expect(said()).toBe("");
    fireEvent.click(screen.getByRole("button", { name: `Next: ${names[1]}` }));
    expect(said()).toContain(names[1]);
    fireEvent.click(screen.getByRole("button", { name: `Previous: ${names[0]}` }));
    fireEvent.click(screen.getByRole("button", { name: `Previous: ${names.at(-1)}` }));
    expect(said()).toContain(names.at(-1));
    expect(said()).toContain(`${names.length} of ${names.length}`);
    fireEvent.click(screen.getByRole("button", { name: `Next: ${names[0]}` }));
    expect(screen.getByTestId("batter-in-3d")).toHaveTextContent(names[0]!);
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith("player_chosen", {
      where: "practice",
      how: "arrow",
    });
  });

  it("points to the teams when none can play, and says when they can't be read", () => {
    haveTeams({ teams: [makeTeam({ roster: { ...rosterOf("x"), pitchers: [] } })] });
    open();
    expect(screen.queryByTestId("start-practice")).not.toBeInTheDocument();
    cleanup();
    haveTeams({ teams: [makeTeam({ roster: rosterOf("y", 13, 8) })] });
    open();
    expect(screen.queryByTestId("start-practice")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage teams" }));
    expect(screen.getByText("elsewhere")).toBeInTheDocument();
    haveTeams({ teams: [], failed: true });
    open();
    expect(screen.getByTestId("could-not-read")).toBeInTheDocument();
  });
});

describe("batting", () => {
  it("teaches first, which can be skipped", async () => {
    await start();
    expect(screen.getByTestId("practice-lesson")).toHaveTextContent("Just watch");
    fireEvent.click(screen.getByRole("button", { name: "Skip the lesson" }));
    expect(screen.queryByTestId("practice-lesson")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("battingPractice")!).taught).toBe(true);
  });

  it("doesn't go on to up and down before somebody has hit the ball", async () => {
    await start();
    const lesson = () => screen.queryByTestId("practice-lesson")?.textContent ?? "";
    for (let i = 0; i < 300 && !/swing when/.test(lesson()); i++) play(0.05);
    const canSwing = vi.spyOn(BattingRound.prototype, "canSwing", "get");
    for (let i = 0; i < 300 && canSwing.mock.results.at(-1)?.value !== true; i++) {
      fireEvent.keyDown(window, { code: "Space" });
      play(0.05);
    }
    for (let i = 0; i < 300 && !/too soon/.test(lesson()); i++) play(0.05);
    expect(lesson()).toMatch(/too soon/);
  });

  it("swings with the button or Space, counts it, and throws the next pitch", async () => {
    await start();
    play(2.2);
    // What is coming stays a secret until the swing.
    expect(screen.getByTestId("practice-result")).toBeEmptyDOMElement();
    fireEvent.pointerDown(screen.getByTestId("swing-button"), { button: 0, pointerType: "touch" });
    play(0.6);
    expect(swings()).toBe("1");
    expect(screen.getByTestId("practice-result")).toHaveTextContent(
      /early|late|perfect|right on time|good contact/i,
    );
    expect(screen.getByTestId("practice-pitch")).toHaveTextContent(
      /^[A-Z][a-z]+, \d{2,3} mph at full speed$/,
    );
    expect(sendEvent).toHaveBeenCalledWith("practice_controls", {
      ...{ mode: "batting", control: "touch", side: "off", swing: "flick", meters: "on" },
    });
    play(4);
    expect(screen.getByTestId("practice-result")).toBeEmptyDOMElement();
    fireEvent.keyDown(window, { code: "ArrowUp" });
    play(1.4);
    for (let i = 0; i < 40 && swings() === "1"; i++) {
      fireEvent.keyDown(window, { code: "Space" });
      play(0.2);
    }
    fireEvent.keyUp(window, { code: "ArrowUp" });
    expect(swings()).toBe("2");
    expect(scene.setUpPractice).toHaveBeenCalled();
  });

  it("shows when and where the bat met the ball, until somebody turns that off", async () => {
    const timing = vi.spyOn(BattingRound.prototype, "timing", "get");
    await start();
    const isNow = () => timing.mock.results.at(-1)?.value?.isNow === true;
    for (let i = 0; i < 100 && !isNow(); i++) play(0.05);
    const button = screen.getByTestId("swing-button");
    fireEvent.pointerDown(button, { button: 0, pointerType: "touch" });
    fireEvent.pointerUp(button, { pointerType: "touch" });
    play(0.6);
    expect(screen.getByTestId("timing-meter")).toBeInTheDocument();
    expect(screen.getByTestId("contact-meter")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: /^Batting help/ }));
    fireEvent.click(screen.getByLabelText("Swing meters"));
    fireEvent.click(screen.getByRole("button", { name: "Close and play" }));
    expect(screen.queryByTestId("timing-meter")).not.toBeInTheDocument();
    expect(screen.queryByTestId("contact-meter")).not.toBeInTheDocument();
    expect(screen.getByTestId("practice-result")).not.toBeEmptyDOMElement();
    expect(JSON.parse(localStorage.getItem("battingPractice")!).meters).toBe(false);
  });

  it("keeps what came of a swing up until the next windup, or until the next tap", async () => {
    const timing = vi.spyOn(BattingRound.prototype, "timing", "get");
    const next = vi.spyOn(BattingRound.prototype, "next");
    await start();
    const isNow = () => timing.mock.results.at(-1)?.value?.isNow === true;
    const tap = () => {
      const button = screen.getByTestId("swing-button");
      fireEvent.pointerDown(button, { button: 0, pointerType: "touch" });
      fireEvent.pointerUp(button, { pointerType: "touch" });
    };
    const hitUntilNext = () => {
      for (let i = 0; i < 200 && !isNow(); i++) play(0.05);
      tap();
      const { length } = next.mock.calls;
      for (let i = 0; i < 400 && next.mock.calls.length === length; i++) play(0.05);
    };
    const result = screen.getByTestId("practice-result");
    hitUntilNext();
    play(2);
    expect(result).not.toBeEmptyDOMElement();
    expect(screen.getByTestId("contact-meter")).toBeVisible();
    // Which pitches come can be chosen again meanwhile.
    expect(screen.getByRole("button", { name: /^Pitches/ })).toBeVisible();
    play(1.2);
    expect(result).toBeEmptyDOMElement();
    hitUntilNext();
    play(0.5);
    expect(result).not.toBeEmptyDOMElement();
    tap();
    expect(result).toBeEmptyDOMElement();
  });

  it("lets the ball hiss for as long as it takes to come, however slow the pitch is", async () => {
    await start();
    playSound.mockClear();
    play(2.2);
    const [, , , seconds] = playSound.mock.calls.find(([sound]) => sound === "pitch_hiss")!;
    // The first level is three and a half times slower than a real pitch.
    expect(seconds).toBeGreaterThan(0.38 * 3.4);
    expect(seconds).toBeLessThan(0.6 * 3.6);
  });

  it("swishes at the tap, once for every swing, however long the finger may still decide", async () => {
    await start();
    const swishes = () => playSound.mock.calls.filter(([sound]) => sound === "bat_miss");
    playSound.mockClear();
    const tap = () => {
      const button = screen.getByTestId("swing-button");
      fireEvent.pointerDown(button, { button: 0, pointerType: "touch" });
      const heardAtOnce = swishes().length;
      fireEvent.pointerUp(button, { pointerType: "touch" });
      return heardAtOnce;
    };
    // The ball is still in the pitcher's hand.
    expect(tap()).toBe(0);
    play(2.2);
    expect(tap()).toBe(1);
    expect(swishes()).toEqual([["bat_miss", [0, 0.9, 0], 1]]);
    tap();
    play(2);
    expect(swishes()).toHaveLength(1);
    expect(playSound).not.toHaveBeenCalledWith("backstop", expect.anything(), expect.anything());
  });

  it("draws the swipe only for a swing, and only until the bat gets there", async () => {
    await start();
    const stage = screen.getByTestId("batting-stage");
    const line = () => stage.querySelector("polyline")!.getAttribute("points") ?? "";
    const finger = (type: "pointerDown" | "pointerMove" | "pointerUp", clientY: number) =>
      fireEvent[type](stage, {
        button: 0,
        pointerId: 1,
        pointerType: "touch",
        clientX: 50,
        clientY,
      });
    // The ball is still in the pitcher's hand.
    finger("pointerDown", 300);
    finger("pointerMove", 250);
    finger("pointerUp", 250);
    expect(line()).toBe("");
    play(2.2);
    finger("pointerDown", 300);
    finger("pointerMove", 295);
    const drawn = line();
    expect(drawn).not.toBe("");
    // Long decided, and the bat is still on its way.
    play(0.05);
    finger("pointerMove", 200);
    expect(line().length).toBeGreaterThan(drawn.length);
    const until = line();
    play(0.3);
    finger("pointerMove", 100);
    expect(line()).toBe(until);
    await waitFor(() => expect(line()).toBe(""), { timeout: 2000 });
  });

  it("swings where the flick goes, and straight without one, whatever Tap was set to", async () => {
    localStorage.setItem("battingPractice", JSON.stringify({ taught: true, height: "low" }));
    const steer = vi.spyOn(BattingRound.prototype, "steer");
    const swing = vi.spyOn(BattingRound.prototype, "swing");
    await start();
    play(2.2);
    const stage = screen.getByTestId("batting-stage");
    const finger = { button: 0, pointerId: 1, pointerType: "touch", clientX: 50 };
    fireEvent.pointerDown(stage, { ...finger, clientY: 300 });
    expect(swing).toHaveBeenLastCalledWith(expect.objectContaining({ loft: 0, mayFlick: true }));
    fireEvent.pointerMove(stage, { ...finger, clientY: 180 });
    expect(steer).toHaveBeenLastCalledWith(5);
  });

  it("lets a slipping finger change nothing once Tap is chosen", async () => {
    const steer = vi.spyOn(BattingRound.prototype, "steer");
    const swing = vi.spyOn(BattingRound.prototype, "swing");
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: "Tap" }));
    fireEvent.click(screen.getByRole("button", { name: /^Down/ }));
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    play(2.2);
    const stage = screen.getByTestId("batting-stage");
    const finger = { button: 0, pointerId: 1, pointerType: "touch", clientX: 50 };
    fireEvent.pointerDown(stage, { ...finger, clientY: 300 });
    fireEvent.pointerMove(stage, { ...finger, clientY: 180 });
    // No line under the finger either.
    expect(stage.querySelector("polyline")).toBeNull();
    fireEvent.pointerUp(stage, { ...finger, clientY: 180 });
    expect(swing).toHaveBeenLastCalledWith(expect.objectContaining({ loft: -10, mayFlick: false }));
    expect(steer).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("battingPractice")!)).toMatchObject({
      ...{ flicks: false, height: "low" },
    });
  });

  describe("Walt", () => {
    type Told = { came: string; feet: number | null; isLongest: boolean; faster: boolean };
    const told = (): Told[] => walt.swung.mock.calls.map(([swing]) => swing);
    /** Swings as the ball comes over the plate, and sees at once whom that told what. */
    const swingInTime = (isNow: () => boolean) => {
      for (let i = 0; i < 400 && !isNow(); i++) play(0.05);
      fireEvent.keyDown(window, { code: "Space" });
      play(0.3);
    };
    const watch = () => {
      const timing = vi.spyOn(BattingRound.prototype, "timing", "get");
      return () => timing.mock.results.at(-1)?.value?.isNow === true;
    };

    it("has his words above the ones about a hit until the next pitch", async () => {
      const isNow = watch();
      await start();
      const isHigh = () =>
        screen.getByTestId("practice-strip").contains(screen.getByTestId("practice-caption"));
      act(() => sayLine({ speaker: "play_by_play", text: "It got out!" }));
      expect(isHigh()).toBe(false);
      for (let i = 0; i < 5 && !screen.queryByTestId("contact-meter"); i++) swingInTime(isNow);
      expect(screen.getByTestId("contact-meter")).toBeVisible();
      expect(isHigh()).toBe(true);
      for (let i = 0; i < 400 && screen.queryByTestId("contact-meter"); i++) play(0.05);
      expect(isHigh()).toBe(false);
    });

    it("is told of a hit once everybody has seen what came of it, and only once", async () => {
      const isNow = watch();
      await start();
      for (let i = 0; i < 5; i++) {
        const before = told().length;
        swingInTime(isNow);
        const atOnce = told().slice(before);
        expect(atOnce.filter(({ came }) => came !== "miss")).toEqual([]);
        play(10);
        expect(told()).toHaveLength(Number(swings()));
      }
      expect(told().some(({ came }) => came !== "miss")).toBe(true);
    });

    it("is told how far it went, whether that is the longest, and of faster pitches", async () => {
      const isNow = watch();
      await start();
      const level = () => JSON.parse(localStorage.getItem("battingPractice") ?? "{}").level ?? 0;
      let longest = 0;
      const seen = { longest: new Set<boolean>(), faster: new Set<boolean>() };
      for (let i = 0; i < 30 && seen.longest.size + seen.faster.size < 4; i++) {
        const [was, before] = [level(), told().length];
        swingInTime(isNow);
        play(10);
        for (const { came, feet, isLongest, faster } of told().slice(before)) {
          expect(faster).toBe(level() !== was);
          seen.faster.add(faster);
          if (feet === null || came === "foul") continue;
          expect(isLongest).toBe(feet > longest);
          seen.longest.add(isLongest);
          longest = Math.max(longest, feet);
          // The park's own scoreboard has it.
          const totals = expect.arrayContaining([{ label: "Farthest", value: `${longest} ft` }]);
          expect(scene.setScoreboard).toHaveBeenLastCalledWith(
            expect.objectContaining({ practice: expect.objectContaining({ totals }) }),
          );
        }
      }
      expect(seen).toEqual({ longest: new Set([true, false]), faster: new Set([true, false]) });
    });
  });

  it("has the 3D game's picture and sound settings on a page of the pause menu", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const row = () => screen.getByRole("button", { name: /^Picture, sound and captions/ });
    fireEvent.click(row());
    expect(screen.getByRole("button", { name: "Back to the pause menu" })).toHaveFocus();
    fireEvent.change(screen.getByLabelText("3D resolution"), { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: "Mute crowd" }));
    expect(walt.setOn).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Mute announcer" }));
    expect(walt.setOn).toHaveBeenLastCalledWith(false);
    // The words of somebody who is muted can still be read.
    expect(walt.setCaptions).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByLabelText("Captions"));
    expect(walt.setCaptions).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText("Caption size"), { target: { value: "larger" } });
    expect(JSON.parse(localStorage.getItem("broadcastSettings")!)).toMatchObject({
      ...{ renderScale: 75, captions: false, captionSize: "larger" },
      muted: { crowd: true, effects: false, booth: true },
    });
    // Escape goes back a page, and then on with practice, wherever the focus went.
    screen.getByTestId("batting-stage").focus();
    expect(fireEvent.keyDown(document.activeElement!, { key: "Escape", code: "Escape" })).toBe(
      false,
    );
    expect(row()).toHaveFocus();
    expect(row()).toHaveTextContent("75%. Captions off");
    fireEvent.keyDown(row(), { key: "Escape", code: "Escape" });
    expect(screen.queryByTestId("practice-pause")).not.toBeInTheDocument();
  });

  it("shows what Walt says, away from the words about a hit and from an open menu", async () => {
    await start();
    expect(screen.queryByTestId("practice-caption")).not.toBeInTheDocument();
    const say = (text: string) => act(() => sayLine({ speaker: "play_by_play", text }));
    say("Bat up, here they come.");
    const caption = () => screen.queryByTestId("practice-caption");
    expect(caption()).toHaveTextContent("WaltBat up, here they come.");
    fireEvent.click(screen.getByRole("button", { name: /^Pitches/ }));
    expect(caption()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Fastballs/ }));
    expect(caption()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(caption()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    expect(caption()).toBeInTheDocument();
    act(() => sayLine(null));
    expect(caption()).not.toBeInTheDocument();
  });

  it("moves the Swing button to the left and remembers it", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: /^Batting help/ }));
    fireEvent.click(screen.getByRole("button", { name: "Left" }));
    expect(localStorage.getItem("practiceButton")).toBe('"left"');
    const button = screen.getByTestId("swing-button");
    expect(getComputedStyle(button.parentElement!).flexDirection).toBe("row-reverse");
    // The free space is on its other side, so that it stands at the left edge.
    expect(getComputedStyle(button).marginInlineEnd).toBe("auto");
    expect(getComputedStyle(button).marginInlineStart).not.toBe("auto");
  });

  it("swings with Space after a pitch type was picked with the mouse", async () => {
    await start();
    play(0.5);
    const pick = screen.getByRole("button", { name: "Pitches: mix" });
    fireEvent.pointerDown(pick);
    fireEvent.click(pick);
    const fast = screen.getByRole("button", { name: "Fastballs" });
    fireEvent.pointerDown(fast);
    fireEvent.click(fast);
    const button = screen.getByRole("button", { name: /^Pitches: fastballs/ });
    expect(button).toHaveFocus();
    // It would press the button if nobody prevented it.
    expect(fireEvent.keyDown(button, { code: "Space" })).toBe(false);
    fireEvent.keyDown(button, { code: "Tab" });
    expect(fireEvent.keyDown(button, { code: "Space" })).toBe(true);
  });

  it("holds the menu's music while somebody bats, not while they choose", async () => {
    open();
    expect(isMenuMusicHeld()).toBe(false);
    fireEvent.click(screen.getByTestId("start-practice"));
    expect(isMenuMusicHeld()).toBe(true);
    await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
    fireEvent.click(screen.getByTestId("practice-leave"));
    await waitFor(() => expect(isMenuMusicHeld()).toBe(false));
  });

  it("holds the notice of a new version until the player pauses or leaves", async () => {
    await start();
    expect(getGameMoment()).toBe("practice");
    fireEvent.keyDown(window, { code: "KeyP", ctrlKey: true });
    expect(getGameMoment()).toBe("practice");
    fireEvent.keyDown(window, { code: "KeyP" });
    expect(getGameMoment()).toBeNull();
    expect(screen.getByRole("button", { name: "Go on" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    expect(getGameMoment()).toBe("practice");
    expect(screen.getByTestId("batting-stage")).toHaveFocus();
    fireEvent.click(screen.getByTestId("practice-leave"));
    await waitFor(() => expect(getGameMoment()).toBeNull());
  });

  it("pauses under the header's menu and leaves the focus there", async () => {
    const page = (isOpen: boolean) => (
      <ThemeProvider theme={theme}>
        <HeaderPanelOpen value={isOpen}>
          <button type="button">In the menu</button>
          <RouterProvider router={router} />
        </HeaderPanelOpen>
      </ThemeProvider>
    );
    const router = createMemoryRouter([{ path: "/", element: <BattingPracticePage /> }]);
    const { rerender } = render(page(false));
    fireEvent.click(screen.getByTestId("start-practice"));
    await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
    const inMenu = screen.getByRole("button", { name: "In the menu" });
    act(() => inMenu.focus());
    rerender(page(true));
    expect(screen.getByRole("button", { name: "Go on" })).toBeInTheDocument();
    expect(inMenu).toHaveFocus();
  });

  it("changes the pitches with M", async () => {
    await start();
    fireEvent.keyDown(window, { code: "KeyM" });
    expect(screen.getByRole("button", { name: /^Pitches: fastballs/ })).toBeInTheDocument();
    // Held down, it doesn't run through all of them.
    fireEvent.keyDown(window, { code: "KeyM", repeat: true });
    expect(screen.getByRole("button", { name: /^Pitches: fastballs/ })).toBeInTheDocument();
  });

  it.each(["touch", "mouse"])(
    "changes the level right on the picture with a %s, without a pause or a swing",
    async (pointerType) => {
      await start();
      const press = (button: HTMLElement) => {
        fireEvent.pointerDown(button, { button: 0, pointerId: 1, pointerType });
        fireEvent.pointerUp(button, { pointerId: 1, pointerType });
        fireEvent.click(button, { detail: 1 });
      };
      const harder = () => screen.queryByRole("button", { name: "Harder level" });
      play(2.2);
      const level = screen.getByTestId("practice-change-level");
      expect(harder()).toBeNull();
      press(level);
      press(harder()!);
      press(harder()!);
      expect(level).toHaveAccessibleName("Level 3 of 9");
      // This pitch is on its way at the old speed.
      expect(screen.getByTestId("practice-strip")).toHaveTextContent("from the next pitch");
      press(screen.getByRole("button", { name: "Easier level" }));
      press(screen.getByRole("button", { name: "Easier level" }));
      expect(level).toHaveAccessibleName("Level 1 of 9");
      // Back at the level it came with, nothing waits for the next one.
      expect(screen.getByTestId("practice-strip")).not.toHaveTextContent("from the next pitch");
      expect(screen.getByTestId("practice-result")).toBeEmptyDOMElement();
      expect(screen.queryByRole("button", { name: "Go on" })).toBeNull();
      // L does the same as a press.
      fireEvent.keyDown(window, { code: "KeyL" });
      expect(harder()).toBeNull();
      fireEvent.keyDown(window, { code: "KeyL" });
      expect(harder()).toBeInTheDocument();
      // The swing is still there to take, and puts it away.
      fireEvent.keyDown(window, { code: "Space" });
      expect(harder()).toBeNull();
    },
  );

  it("shows the keys for the first swings, and again when they are switched on", async () => {
    await start();
    fireEvent.keyDown(window, { code: "KeyL" });
    expect(document.activeElement).toBe(screen.getByTestId("practice-change-level"));
    for (let i = 0; i < 80 && Number(swings()) < 3; i++) {
      fireEvent.keyDown(window, { code: "Space" });
      play(0.5);
    }
    expect(screen.queryByTestId("practice-keys")).not.toBeInTheDocument();
    for (let press = 0; press < 2; press++) {
      fireEvent.click(screen.getByRole("button", { name: "Pause" }));
      fireEvent.click(screen.getByRole("button", { name: /^Batting help/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Keys on screen" }));
      fireEvent.click(screen.getByRole("button", { name: "Back to the pause menu" }));
      fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    }
    expect(screen.getByTestId("practice-keys")).toBeInTheDocument();
  });

  it("says in a corner what the air is like", async () => {
    await start();
    expect(screen.getByTestId("practice-weather")).toHaveTextContent(/^\d+°, .*wind/);
  });

  it("stands still while paused, and goes on", async () => {
    await start();
    fireEvent.keyDown(window, { code: "KeyP" });
    const drawn = () => scene.render.mock.lastCall as unknown as [{ time: number }];
    play(0.2);
    const { time } = drawn()[0];
    play(1);
    expect(drawn()[0].time).toBe(time);
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    play(0.5);
    expect(drawn()[0].time).toBeGreaterThan(time);
  });

  it("changes which pitches come and how to swing, without swinging", async () => {
    await start();
    play(2.2);
    fireEvent.click(screen.getByRole("button", { name: "Pitches: mix" }));
    const choices = within(screen.getByRole("group", { name: "Which pitches come" }));
    fireEvent.pointerDown(choices.getByRole("button", { name: "Fastballs" }), { button: 0 });
    fireEvent.click(choices.getByRole("button", { name: "Fastballs" }));
    expect(screen.getByRole("button", { name: /^Pitches: fastballs/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.queryByRole("button", { name: /^Up/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tap" }));
    fireEvent.click(screen.getByRole("button", { name: /^Up/ }));
    expect(screen.getByRole("button", { name: /^Up/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    play(3);
    expect(swings()).toBe("0");
  });

  it("changes the pitchers' hand from the pause screen, from the next pitch on", async () => {
    await start();
    const arm = () => scene.setUpPractice.mock.lastCall![0];
    let late = 0;
    scene.render.mockImplementation(({ script }) => {
      const throws = script.actors.find(({ role }: { role: string }) => role === "P").throws;
      if (throws !== arm()) late += 1;
    });
    for (const hand of ["L", "R", "L"]) {
      fireEvent.click(screen.getByRole("button", { name: "Pause" }));
      fireEvent.change(screen.getByLabelText("Pitcher throws"), { target: { value: hand } });
      fireEvent.click(screen.getByRole("button", { name: "Go on" }));
      // Frame by frame, so that React gets to work in between as it does in a browser.
      for (let t = 0; t < 8; t += 0.05) play(0.05);
      expect(arm()).toBe(hand);
    }
    // The screen and the basket change sides with the pitcher, a picture later at most.
    expect(late).toBeLessThanOrEqual(3);
    scene.render.mockReset();
  });

  it("turns the timing help and the strike zone box off, and remembers it", async () => {
    await start();
    play(0.2);
    expect(scene.helpHitter.mock.lastCall).toMatchObject([{ hasBox: true }, true]);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: /^Batting help/ }));
    for (const name of ["Strike zone box", "Timing help"])
      fireEvent.click(screen.getByRole("checkbox", { name }));
    fireEvent.click(screen.getByRole("button", { name: "Back to the pause menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Go on" }));
    play(2.4);
    expect(scene.helpHitter.mock.lastCall).toMatchObject([{ hasBox: false, ahead: null }, true]);
    expect(JSON.parse(localStorage.getItem("battingPractice")!)).toMatchObject({
      ...{ box: false, timing: false },
    });
  });

  it("puts practice on the scoreboard and nothing of a game", async () => {
    await start();
    expect(scene.setScoreboard).toHaveBeenCalledWith(
      expect.objectContaining({ practice: expect.objectContaining({ title: "Batting practice" }) }),
    );
  });

  it("reports what was played on the way back to the players", async () => {
    await start();
    play(6);
    tellReport("heard");
    fireEvent.click(screen.getByTestId("practice-leave"));
    await waitFor(() => expect(screen.getByTestId("start-practice")).toBeInTheDocument());
    expect(sendEvent).toHaveBeenCalledWith(
      "practice_played",
      expect.objectContaining({
        mode: "batting",
        pitches: 1,
        swings: 0,
        speed: "slow",
        announcer: "heard",
        captions: "on",
      }),
    );
  });

  it("reports whether the level, the pitches and the keys were used", async () => {
    const played = () => sendEvent.mock.calls.filter(([name]) => name === "practice_played");
    const leave = async () => {
      fireEvent.click(screen.getByTestId("practice-leave"));
      await waitFor(() => expect(screen.getByTestId("start-practice")).toBeInTheDocument());
    };
    await start();
    play(6);
    await leave();
    const kept = { level_choice: "kept", pitch_choice: "kept", shortcuts: "none" };
    expect(played().at(-1)?.[1]).toMatchObject(kept);
    fireEvent.click(screen.getByTestId("start-practice"));
    await waitFor(() => expect(screen.getByTestId("batting-stage")).toBeInTheDocument());
    play(6);
    fireEvent.keyDown(window, { code: "KeyM" });
    fireEvent.keyDown(window, { code: "KeyL" });
    fireEvent.click(screen.getByRole("button", { name: "Harder level" }));
    await leave();
    const used = { level_choice: "changed", pitch_choice: "changed", shortcuts: "used" };
    expect(played().at(-1)?.[1]).toMatchObject(used);
  });

  it("offers another try when there is no 3D picture, and keeps the swings", async () => {
    await start();
    play(2.2);
    fireEvent.keyDown(window, { code: "Space" });
    play(0.6);
    expect(swings()).toBe("1");
    const ready = vi.mocked(useBroadcastScene).getMockImplementation()!;
    vi.mocked(useBroadcastScene).mockReturnValue({ phase: "failed", reason: "Lost" } as never);
    // The next pitch would come.
    play(4);
    // Nothing goes on behind the message.
    expect(fireEvent.keyDown(window, { code: "Space" })).toBe(true);
    fireEvent.keyDown(window, { code: "KeyP" });
    const message = screen.getByTestId("practice-no-picture");
    expect(within(message).getByRole("alert")).toHaveTextContent(
      "We lost the picture. Your hits are kept.",
    );
    expect(screen.queryByText("Paused")).not.toBeInTheDocument();
    scene.setScoreboard.mockClear();
    scene.setUpPractice.mockClear();
    vi.mocked(useBroadcastScene).mockImplementation(ready);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(vi.mocked(useBroadcastScene).mock.lastCall![0].attempt).toBe(1);
    // It waits for the player.
    expect(screen.getByText("Paused")).toBeVisible();
    expect(swings()).toBe("1");
    expect(scene.setUpPractice).toHaveBeenCalled();
  });

  /** One swing, long enough for whatever comes of it. */
  const swingOnce = () => {
    play(2.2);
    fireEvent.keyDown(window, { code: "Space" });
    play(0.6);
  };

  it("goes on with the same results after the phone closed the page", async () => {
    await start();
    swingOnce();
    expect(swings()).toBe("1");
    expect(walt.welcome).toHaveBeenLastCalledWith(expect.objectContaining({ isBack: false }));
    cleanup();
    const kept = JSON.parse(localStorage.getItem("battingProgress")!);
    const cone = { at: [5, 0, -90], isLongest: true };
    localStorage.setItem("battingProgress", JSON.stringify({ ...kept, marks: [cone] }));

    open();
    const goOn = screen.getByTestId("start-practice");
    expect(goOn).toHaveTextContent(/Go on: contact [01] of 1/);
    scene.setScoreboard.mockClear();
    fireEvent.click(goOn);
    await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
    await waitFor(() => expect(scene.setScoreboard).toHaveBeenCalled());
    expect(swings()).toBe("1");
    expect(scene.markPractice).toHaveBeenCalledWith([5, 0, -90], true);
    expect(walt.welcome).toHaveBeenLastCalledWith(expect.objectContaining({ isBack: true }));
    swingOnce();
    expect(swings()).toBe("2");
  });

  it("starts from nothing when that is asked for, and for somebody else", async () => {
    await start();
    swingOnce();
    fireEvent.click(screen.getByTestId("practice-leave"));
    expect(screen.getByTestId("start-practice")).toHaveTextContent("Go on");
    const others = within(screen.getByTestId("player-side")).getAllByRole("button");
    fireEvent.click(others[3]!);
    expect(screen.getByTestId("start-practice")).toHaveTextContent("Start batting");
    expect(screen.queryByRole("button", { name: "Start over" })).not.toBeInTheDocument();
    fireEvent.click(others[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    await screen.findByTestId("batting-stage", {}, { timeout: 10_000 });
    await waitFor(() => expect(swings()).toBe("0"));
    // Pressed by mistake, nothing is lost before the first swing.
    fireEvent.click(screen.getByTestId("practice-leave"));
    expect(screen.getByTestId("start-practice")).toHaveTextContent("of 1");
  });

  it("says why when the picture can't be downloaded", async () => {
    vi.mocked(useBroadcastScene).mockReturnValue({
      phase: "failed",
      reason: "",
      cause: "download",
    } as never);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    open();
    fireEvent.click(screen.getByTestId("start-practice"));
    expect(await screen.findByText(/You're offline/)).toBeInTheDocument();
    vi.mocked(vi.spyOn(navigator, "onLine", "get")).mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Choose another player" }));
    expect(screen.getByTestId("start-practice")).toBeVisible();
  });

  it("doesn't speak of a lost picture when there never was one", async () => {
    vi.mocked(useBroadcastScene).mockReturnValue({
      phase: "failed",
      reason: "",
      cause: "never_came",
    } as never);
    open();
    fireEvent.click(screen.getByTestId("start-practice"));
    expect(await screen.findByText(/The ballpark didn't open/)).toBeInTheDocument();
    expect(screen.queryByText(/We lost the picture/)).not.toBeInTheDocument();
  });
});
