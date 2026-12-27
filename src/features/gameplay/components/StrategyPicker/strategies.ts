import type { Strategy } from "@feat/gameplay/context/index";

/**
 * Describe each strategy’s benefits and costs relative to Balanced using results from
 * complete games. See “What a strategy is worth” in
 * packages/engine/docs/decisions.md and update both descriptions together.
 */
export const STRATEGIES: { value: Strategy; name: string; effect: string }[] = [
  {
    value: "balanced",
    name: "Balanced",
    effect: "A bit of everything, with no strong side and no weak one.",
  },
  {
    value: "aggressive",
    name: "Aggressive",
    effect: "Swings and runs more. More home runs, but far fewer walks.",
  },
  {
    value: "patient",
    name: "Patient",
    effect: "Waits for a good pitch. Far more walks, but hardly any steals.",
  },
  {
    value: "contact",
    name: "Contact",
    effect: "Misses less. Fewer strikeouts and more hits, but a little less power.",
  },
  {
    value: "power",
    name: "Power",
    effect: "Swings hard, runs less. More home runs, but many more strikeouts.",
  },
];
