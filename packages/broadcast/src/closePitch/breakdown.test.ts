import { thrownPitch } from "@blipit/scene3d/renderer/zone/thrownPitch";
import { describe, expect, it } from "vitest";

import { breakdownFor } from "../director/replays";
import { boothRequests } from "../hooks/boothRequests";
import { breakdownAt, discussionTime } from "./breakdown";
import { closeLookOf } from "./closeLook";
import { scripts, strikeout, TV } from "./closePitches.testHelper";

/** Close pitches the broadcast shows again. */
const again = scripts.filter((script) => breakdownFor(script, TV));

describe("the replay of a close pitch", () => {
  it("shows the pitch from the hand to the zone, and stands there to be argued about", () => {
    // One of the strikes, one of the balls, the strikeout and the walk.
    expect(again.map(({ event }) => event.seq)).toEqual([5, 8, 9, 10]);
    for (const script of again) {
      const clip = breakdownFor(script, TV)!;
      const pitch = thrownPitch(script)!;
      expect(clip).toMatchObject({ to: pitch.cross, zone: true, shot: { kind: "plate_zone" } });
      expect(clip.from).toBeLessThan(pitch.release);
      const { breakdown, verdict } = discussionTime(clip);
      expect(breakdown).toBeGreaterThan(3);
      expect(breakdown + verdict).toBeLessThan(10);
    }
  });

  it("is only for pitches worth it, at a pace with time for it, for viewers who want replays", () => {
    for (const script of scripts) {
      const big = closeLookOf(script.event)?.level === "breakdown";
      expect(breakdownFor(script, TV) !== null).toBe(big && thrownPitch(script) !== null);
    }
    for (const script of again) {
      const ended = script.event.kind === "pitch" && script.event.result !== null;
      expect(breakdownFor(script, { ...TV, pacing: "brisk" }) !== null).toBe(ended);
      expect(breakdownFor(script, { ...TV, pacing: "fast" })).toBeNull();
      expect(breakdownFor(script, { ...TV, enabled: false })).toBeNull();
    }
  });

  it("comes after the call, and while the play still goes on", () => {
    for (const script of again) {
      const at = breakdownAt(script);
      expect(at).toBeGreaterThan(script.revealAt + 1);
      expect(at).toBeLessThanOrEqual(script.duration);
    }
  });

  it("asks the announcers to talk about it, after the call and never before", () => {
    const script = strikeout;
    const breakdown = breakdownFor(script, TV);
    const requests = boothRequests(script, { style: "television", rate: 1, breakdown });
    expect(requests.map(({ beat }) => beat).slice(-2)).toEqual(["breakdown", "verdict"]);
    for (const request of requests) {
      const open = request.presented === script.event.after;
      expect(request.close !== undefined).toBe(open);
      expect(request.shownAgain ?? false).toBe(open);
    }
    const plain = boothRequests(script, { style: "television", rate: 1 });
    expect(plain.map(({ beat }) => beat)).not.toContain("breakdown");
    expect(plain.some(({ shownAgain }) => shownAgain)).toBe(false);
  });
});
