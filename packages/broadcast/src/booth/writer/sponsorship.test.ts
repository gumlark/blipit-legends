import { type Sponsor, SPONSORS } from "@blipit/scene3d/timeline/commercials";
import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import type { ClipLibrary } from "../recorded/library";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothLine, BoothRequest, CommentaryStyle } from "../types";
import { commercialPool, sponsorOf } from "./commercials";
import { createCommentaryWriter } from "./index";
import { SIGN_OFF } from "./phrases/breaks";
import { ALTERNATES, COMMERCIALS, CREDITS } from "./phrases/commercials";
import { secondsFor } from "./words";

const initial = makeNamedMatchup(4);
const ended: State = { ...initial, inning: 9, score: [4, 3], gameOver: true };
const credits = [...Object.values(CREDITS.pregame), ...Object.values(CREDITS.postgame)];
const credited = (line: BoothLine) => credits.some((text) => text === line.text);
const recorded = (missing: string[] = []): ClipLibrary =>
  ({
    covers: () => true,
    find: (by: string, text: string) => (missing.includes(text) ? null : [by + "/" + text]),
  }) as ClipLibrary;

const booth = (style: CommentaryStyle, library?: ClipLibrary) => {
  const writer = createCommentaryWriter(undefined, library);
  writer.reset(initial);
  return (beat: BoothRequest["beat"], presented: State, available: number) =>
    writer.write({
      event: { kind: "session", seq: 0, before: initial, after: ended, inning: 1, battingTeam: 0 },
      presented,
      beat,
      available,
      style,
      significance: 0,
    });
};

const alternateBreak = (sponsor: Sponsor) => {
  for (let i = 0; i < 200; i++) {
    const state: State = { ...initial, gameInstanceId: "fixture-" + i, inning: 1, atBat: 1 };
    if (sponsorOf(state) !== sponsor || commercialPool(sponsor, state)[0] !== ALTERNATES[sponsor])
      continue;
    return state;
  }
  throw Error("Missing early break for " + sponsor);
};

describe.each(["television", "radio"] as const)("%s sponsorship", (style) => {
  it.each(SPONSORS)("can read either complete %s exchange without mixing recordings", (sponsor) => {
    const state = alternateBreak(sponsor);
    const said = (library?: ClipLibrary) =>
      booth(style, library)("half_break", state, 22).map((l) => l.text);
    const fresh = ALTERNATES[sponsor];
    const original = COMMERCIALS[sponsor];
    for (const line of [said(), said(recorded())]) {
      const start = line.indexOf(fresh[0]);
      expect(line.slice(start, start + 3)).toEqual(fresh);
    }
    const parts = said(recorded([fresh[1]]));
    expect(parts.slice(parts.indexOf(original[0]), parts.indexOf(original[0]) + 3)).toEqual(
      original,
    );
    expect(parts).not.toContain(fresh[0]);
    const unavailable = said(recorded([fresh[1], original[2]]));
    for (const line of [...fresh, ...original]) expect(unavailable).not.toContain(line);
    const short = booth(style)("half_break", state, 1);
    expect(short.flatMap((l) => [...fresh, ...original].filter((s) => s === l.text))).toEqual([]);
  });

  it.each([false, true])(
    "credits each brand once, after the greeting and before sign-off (recorded %s)",
    (useClips) => {
      const say = booth(style, useClips ? recorded() : undefined);
      const pre = say("welcome", initial, 25);
      const post = say("final", ended, 25);
      expect(pre.filter(credited)).toHaveLength(1);
      expect(post.filter(credited)).toHaveLength(1);
      expect(pre.findIndex(credited)).toBeGreaterThan(0);
      expect(post.findIndex(credited)).toBeGreaterThan(0);
      expect(SIGN_OFF).toContain(post.at(-1)!.text);
      expect(pre.find(credited)!.text.includes("Gumlark")).not.toBe(
        post.find(credited)!.text.includes("Gumlark"),
      );
      for (const lines of [pre, post]) {
        const mention = lines.find(credited)!;
        expect(mention.speaker).toBe("play_by_play");
        expect(Boolean(mention.clips)).toBe(useClips);
        expect(mention.within).toBeLessThan(25000);
        expect(secondsFor(lines)).toBeLessThan(25);
      }
      expect(
        [
          ...say("starters", initial, 25),
          ...say("welcome", initial, 25),
          ...say("final", ended, 25),
        ].some(credited),
      ).toBe(false);
    },
  );

  it.each([false, true])(
    "has natural slots in the real pregame rundown (recorded %s)",
    (useClips) => {
      let count = 0;
      for (let i = 0; i < 32; i++) {
        const state = makeNamedMatchup(i + 1);
        const say = booth(style, useClips ? recorded() : undefined);
        const opening = say("welcome", state, 15);
        const starters = say("starters", state, 10);
        const credits = [...opening, ...starters].filter(credited);
        expect(credits.length).toBeLessThanOrEqual(1);
        expect(secondsFor(opening)).toBeLessThanOrEqual(15);
        expect(secondsFor(starters)).toBeLessThanOrEqual(10);
        count += credits.length;
      }
      expect(count).toBeGreaterThan(0);
    },
  );

  it("respects a short slot, late introduction, old recordings and a resumed game", () => {
    const say = booth(style);
    expect(say("welcome", initial, 6).some(credited)).toBe(false);
    expect(say("starters", initial, 20).filter(credited)).toHaveLength(1);
    expect(say("final", ended, 7).some(credited)).toBe(false);
    expect(booth(style)("welcome", { ...initial, inning: 4 }, 25).some(credited)).toBe(false);
    const old = booth(style, recorded(credits));
    const mentions = [...old("welcome", initial, 25), ...old("final", ended, 25)].filter(
      ({ text }) => text === COMMERCIALS.gumlark[0] || text === COMMERCIALS.verticopolis[0],
    );
    expect(mentions).toHaveLength(2);
    expect(mentions.every((l) => l.clips?.length === 1)).toBe(true);
  });
});
