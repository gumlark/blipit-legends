/** What the runners did on a base hit, told right after the hit itself. */
export const FIRST_TO_THIRD = {
  any: [
    "And the runner goes all the way from first to third!",
    "The runner never stopped. First to third!",
    "Around second, and safe at third!",
    "And the runner takes third, all the way from first!",
    "{runner} goes from first to third!",
  ],
  /** They tried to stop it. */
  throw: [
    "Here's the throw to third, and the runner is safe!",
    "The throw goes to third, and it's too late!",
  ],
};

/** Somebody ran himself into an out on a hit. The shortest are for when there is hardly time. */
export const OUT_ON_HIT = {
  stretching: {
    second: [
      "But the batter is thrown out trying for second!",
      "Trying for two, and the throw is in time! Out at second!",
      "Out at second!",
    ],
    third: [
      "But the batter is thrown out trying for third!",
      "Trying for three, and the throw is in time! Out at third!",
      "Out at third!",
    ],
    home: ["But the batter is thrown out trying to score!", "Out at the plate!"],
  },
  runner: {
    second: ["But the runner is thrown out at second!", "Out at second!"],
    third: [
      "But the runner is thrown out at third!",
      "The throw goes to third, and they got the runner!",
      "Out at third!",
    ],
    home: [
      "But the runner is thrown out at the plate!",
      "Here comes the throw home, and they got the runner!",
      "Out at the plate!",
    ],
  },
  /** Tagged far from every bag. */
  between: ["But somebody is caught between bases! Out!", "Caught between bases!"],
  /** Nobody can say where. */
  anywhere: ["But they get an out on the bases!", "And an out on the bases!"],
};

/** Two fielders went for it, and neither had it. The single says so itself. */
export const FELL_BETWEEN = {
  single: [
    "It drops right between them! Base hit!",
    "Nobody gets there! It falls in between two of them!",
    "Two of them went for it, and neither one got it! Base hit!",
    "Right in the middle of everybody! That's a base hit!",
  ],
  more: ["It drops right between them!", "Nobody gets there!"],
};

/** Jim, once the dust has settled. */
export const HIT_REACTION = {
  firstToThird: [
    "First to third. That doesn't show up in the box score, but it wins games.",
    "You make that turn thinking about third, not second.",
    "{ifFlyScores}Now a fly ball might do it. That's what the extra base buys you.",
    "I needed two hits to get that far, Walt.",
  ],
  thrownOut: [
    "You like the hustle. You don't like the out.",
    "The hit was good. The idea after it was not.",
    "You have to know who's got the ball out there, Walt.",
    "I'd have stopped. I'd have had to.",
  ],
  fellBetween: [
    "I had it, you had it, nobody had it.",
    "Somebody has to take charge out there, Walt.",
    "That's three steps and one loud voice away from an out.",
    "Everybody was being polite. That's how those fall in.",
  ],
};
