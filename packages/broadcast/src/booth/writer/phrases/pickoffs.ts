/** Only the throw is visible at release. The ruling belongs to a later cue. */
export const THROW_OVER = {
  1: "Throw to first!",
  2: "Throw to second!",
  3: "Throw to third!",
} as const;

export const PICKOFF = {
  back: ["Back in time.", "He's back."],
  out: ["Picked him off!", "The tag! He's out!"],
  throw: ["The throw gets away!"],
  drop: ["He dropped it!"],
  loose: ["The ball gets away!"],
  excessDisengagement: ["Too many disengagements. That's a balk."],
  balk: ["That's a balk."],
  automaticBall: ["Automatic ball."],
  automaticStrike: ["Automatic strike."],
} as const;

/** For the fastest clock, when there is no time to say more. */
export const QUICK_MOVE = {
  both: "Both move up!",
  second: "He gets second!",
  third: "He gets third!",
} as const;

export const LOOSE_RUNS = {
  one: "A run scores!",
  two: "Two runs are in!",
  winning: "The winning run is home!",
  balk: "Balk, a run scores!",
} as const;

/** Jim comments only on the call that Walt just made. */
export const PICKOFF_COLOR = {
  second: "That's the second disengagement.",
  tag: "The tag beat him back.",
  dive: "He got back with a dive.",
  reset: "That advance resets the disengagement limit.",
} as const;
