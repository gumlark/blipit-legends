/**
 * Jim between innings, by himself, on something everybody just saw. One breath each, no names, so
 * every line can be recorded whole. Each bank is only offered while its fact is true.
 */
export const BREAK_THOUGHT = {
  bigInning: [
    "You could see that one coming apart, one pitch at a time.",
    "After an inning like that, the catcher owes the pitcher a long talk.",
    "The bench gets louder with every hit. Then you can't hear yourself think.",
  ],
  oneRun: [
    "One run doesn't sound like much. Ask me again in the ninth.",
    "That's one. It's the next one that starts to hurt.",
    "They'll take it. Nobody ever gave a run back.",
  ],
  stranded: [
    "They had their chance there. Those are the ones you think about on the bus.",
    "Runners on, and nothing to show for it. That dugout's quiet.",
    "That pitcher just got away with something, and I'd bet everybody knows it.",
  ],
  inOrder: [
    "The infielders love an inning like that. Nobody falls asleep.",
    "Quick innings are a gift. The whole defense sits back down.",
    "That's rhythm. You catch the ball, you throw it back, you go again.",
  ],
  strikeouts: [
    "When you strike out that many, the catcher's hand hurts. It's a good hurt.",
    "The hitters are guessing now. I can tell by the feet.",
    "That's a pitcher who trusts every pitch in the bag today.",
  ],
  tiring: [
    "Watch for the pitches to drift up. That's how a tired arm tells you.",
    "I'd be looking at the bullpen about now, just to see who's looking back.",
    "That's a lot of pitches. The legs go first, Walt, not the arm.",
  ],
  noHits: [
    "Look at the hit column. I'm just going to leave it at that, Walt.",
    "Nobody in that dugout is sitting next to the pitcher. Watch.",
  ],
  tight: [
    "This is when every pitch gets a little heavier.",
    "Close and late. I used to forget to breathe back there.",
    "One swing changes this whole thing. Everybody in the park knows it.",
  ],
  oneSided: [
    "The trailing side needs one good inning. Not a miracle. Just one inning.",
    "With a lead like that, you just throw strikes and let them hit it.",
    "This is when a bench player gets a chance. I liked those innings.",
  ],
  early: [
    "The first time through, everybody's just collecting notes.",
    "I'm watching the strike zone early. You want to know it before you need it.",
  ],
  twoInnings: ["You learn a lot in two innings. Mostly about what you can't throw."],
} as const;

/** Jim, after the last out and before Walt says goodnight. */
export const FINAL_THOUGHT = {
  oneRun: [
    "Take away one run, and we're still playing.",
    "Both of those dugouts are worn out. That was a good one.",
  ],
  shutout: [
    "You can't win if you can't score. That's as deep as I get, Walt.",
    "Nine innings of nothing. That's a pitcher and a catcher thinking the same thing.",
  ],
  slugfest: [
    "I feel sorry for whoever has to wash those pitchers' towels.",
    "Every pitcher in both bullpens is going to sleep well tonight.",
  ],
  extras: [
    "That's a long day behind the plate. My knees hurt from watching.",
    "Free baseball, Walt. I never complained about it. Not out loud.",
  ],
  runaway: [
    "They'll forget this one by breakfast. That's the only thing to do with it.",
    "One side got everything today. It doesn't happen often. Enjoy it.",
  ],
} as const;
