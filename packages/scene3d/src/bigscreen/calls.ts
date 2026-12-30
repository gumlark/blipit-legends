import type { ShowKind } from "../timeline/shows";
import { clapActs, meterActs } from "./acts";

/** What a show asks of the crowd: to clap with the organ, or to get louder and louder. */
export type ScreenCall = "clap" | "warm" | "loud" | "loudest";

/** When the crowd is asked for what, in seconds from the start of the show. */
export const callsIn = (
  show: ShowKind,
  duration: number,
): readonly { at: number; call: ScreenCall }[] => {
  if (show === "clap") return [{ at: clapActs(duration).start, call: "clap" }];
  if (show !== "meter") return [];
  const { start, again, top } = meterActs(duration);
  return [
    { at: start, call: "warm" },
    { at: again, call: "loud" },
    { at: top, call: "loudest" },
  ];
};
