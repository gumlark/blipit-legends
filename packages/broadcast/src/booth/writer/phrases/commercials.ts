import type { Sponsor } from "@blipit/scene3d/timeline/commercials";

/**
 * The joke commercials: Walt reads, Jim asks, Walt answers. Each line is one recording. The
 * sponsors are made up, but for Verticopolis and Gumlark, which are ours.
 */
export const COMMERCIALS: Record<Sponsor, readonly [read: string, asks: string, answer: string]> = {
  whistlestop: [
    "Whistlestop Hot Dogs. Mustard encouraged.",
    "What about ketchup?",
    "They'll serve you. They won't look at you.",
  ],
  brightwater: [
    "Brightwater Plumbing. We answer the phone.",
    "Do they fix the pipes?",
    "One thing at a time, Jim.",
  ],
  kestrel: ["Kestrel Air. Three flights a day.", "Where to?", "They didn't say."],
  verticopolis: [
    "Verticopolis. Build a tower, one floor at a time.",
    "What if the elevator breaks?",
    "Then you hear from the tenants.",
  ],
  gumlark: ["Gumlark. They make games.", "Baseball games?", "You're sitting in one, Jim."],
  your_ad_here: ["This spot is for sale.", "What's in it now?", "Just us, Jim."],
};

/** A second read for each short film, with the same question and visual punchline. */
export const ALTERNATES: typeof COMMERCIALS = {
  whistlestop: [
    "Whistlestop Hot Dogs. Go heavy on the mustard.",
    "Can I get ketchup?",
    "They'll serve you, Jim. They won't look at you.",
  ],
  brightwater: [
    "Brightwater Plumbing. They pick up on the first ring.",
    "And the pipes?",
    "One thing at a time. They just got to the phone.",
  ],
  kestrel: [
    "Kestrel Air. Three flights every day.",
    "Where are we headed?",
    "They left that part out, Jim.",
  ],
  verticopolis: [
    "Verticopolis. Take it one floor at a time.",
    "Elevator out again?",
    "Oh, you'll hear about it from the tenants.",
  ],
  gumlark: [
    "Gumlark. They make games, Jim.",
    "Ever make a baseball game?",
    "You're in one. Look around.",
  ],
  your_ad_here: ["This spot's still for sale.", "Who's got it today?", "Just us. You buying, Jim?"],
};

export const CREDITS = {
  pregame: {
    gumlark: "Today's game is brought to you by Gumlark.",
    verticopolis: "Today's game is brought to you by Verticopolis.",
  },
  postgame: {
    gumlark: "Our thanks to Gumlark for bringing you the game.",
    verticopolis: "Our thanks to Verticopolis for bringing you the game.",
  },
} as const;
