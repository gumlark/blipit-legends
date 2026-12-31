import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { battingSide } from "../timeline/cast";
import { film } from "./games.testHelper";

/** Gumlark, 2026-12-22: "need to fix left helmet, no? The ear guard on the wrong side". */

const SEEN = ["batter", "on_deck", "runner", "exit", "relief"] as const;
type Seen = (typeof SEEN)[number];
const roleOf = ({ role }: ActorTrack) => SEEN.find((name) => role.startsWith(name));
const flapFor = (side: "L" | "R") => (side === "L" ? "r" : "l");

/** Only the plays at which the hitter, the runners or a player changes: helmets show nothing else. */
const whoWearsOne = (events: PlayEvent[]): PlayEvent[] => {
  let last = "";
  return events.filter(({ kind, before }) => {
    const { atBat, batterIndex, baseLayout, baseRunnerIds } = before;
    const now = JSON.stringify([atBat, batterIndex, baseLayout, baseRunnerIds]);
    const changed = now !== last || (kind !== "pitch" && kind !== "steal");
    last = now;
    return changed;
  });
};

/** The ear that a hitter in the box turns to the pitcher. */
const earToPitcher = (track: ActorTrack): "l" | "r" | null => {
  const stance = track.segments.find(({ motion, t1 }) => motion === "bat_stance" && t1 > 0.5);
  if (!stance) return null;
  const { at, yaw } = sampleRoot(track, (stance.t0 + stance.t1) / 2);
  const left = Math.cos(yaw) * -at[0] - Math.sin(yaw) * (-18.4 - at[1]);
  return left > 0 ? "l" : "r";
};

describe("the ear guard of a batting helmet", () => {
  it("covers the ear toward the pitcher, for everybody who wears one", async () => {
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const seed of [2, 3, 42]) {
      const lastAtBat = new Map<string, "l" | "r">();
      for (const script of film(whoWearsOne(playGame(seed).events))) {
        await takeTurn();
        const { event } = script;
        for (const track of script.actors) {
          const { equipment, playerId } = track;
          const role = roleOf(track);
          if (equipment.head !== "helmet" || !role) continue;
          const say = (wanted: "l" | "r" | null | undefined) => {
            if (!wanted) return;
            seen.add(`${role} ${wanted}`);
            if (equipment.earFlap !== wanted)
              wrong.push(`${seed} #${event.seq} ${track.role} ${playerId}: ${equipment.earFlap}`);
          };
          if (role === "batter") {
            say(earToPitcher(track));
            if (playerId && equipment.earFlap) lastAtBat.set(playerId, equipment.earFlap);
          } else if (role === "on_deck" && playerId)
            say(flapFor(battingSide(event.before, playerId)));
          else if (role === "relief" && playerId) say(flapFor(battingSide(event.after, playerId)));
          // Runners and those who walk off keep what they batted in.
          else if (playerId) say(lastAtBat.get(playerId));
        }
      }
    }
    expect(wrong).toEqual([]);
    const all = SEEN.flatMap((role) => [`${role} l`, `${role} r`]);
    expect([...seen].sort()).toEqual(all.sort());
  }, 300_000);
});
