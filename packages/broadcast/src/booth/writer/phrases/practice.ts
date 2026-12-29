/**
 * Walt alone at the batting cage, talking to whoever holds the bat. Dry, short and friendly: he
 * teases the swing, never the person. Each one is said once the ball has come down, so they tell
 * nothing early. The first ones of some moments are his calls from a game, recorded long ago.
 */
export const PRACTICE = {
  /** Practice is opened again, after an earlier visit. */
  back: [
    "You came back. The baseballs were hoping you wouldn't.",
    "Same bat, same cage. Let's see about the results.",
    "Good, you're here. I was running out of things to say to the bucket.",
    "Welcome back. Nobody touched your dent in the fence.",
  ],
  homer: [
    "It got out!",
    "That ball is not coming back.",
    "Somebody in the bleachers just lost a sandwich.",
    "We're going to need another bucket of baseballs.",
    "That one left without saying goodbye.",
    "Do that on a Saturday and they'll sell more hot dogs.",
    "I'd tell you to run, but there's no need.",
    "Well, now you've ruined that baseball for everybody else.",
  ],
  /** A home run that would be long in any ballpark. */
  moonshot: [
    "That one needs a boarding pass.",
    "Call the parking lot. Tell them to look up.",
    "I lost sight of it, and I've got the good glasses on.",
    "That ball is somebody else's problem now, two streets over.",
  ],
  hit: [
    "Yes! A hit!",
    "Now that made the right noise.",
    "You could hang that one on the wall.",
    "That'll play anywhere they sell peanuts.",
    "The outfield grass felt that one.",
    "Keep that swing. Put it somewhere safe.",
  ],
  grounder: [
    "The worms did not care for that one.",
    "The ball had other plans. Small ones.",
    "I've seen harder contact in a revolving door.",
    "That one's going to need directions.",
  ],
  popUp: [
    "Got under it.",
    "Popped it up.",
    "Plenty of height. Not much else.",
    "That one's going to come down with snow on it.",
  ],
  /** A fly ball or a line drive that a fielder had. */
  caught: [
    "That's an out in any league, and a few backyards.",
    "Right at somebody. They stand there on purpose.",
    "Good idea. Wrong neighborhood.",
  ],
  foul: [
    "Got a piece of it.",
    "Foul ball.",
    "Good swing, wrong county.",
    "The white lines are more than a suggestion.",
  ],
  miss: [
    "Big swing. Nothing there.",
    "Swung right through it.",
    "Nice breeze, though.",
    "The ball sends its regards.",
    "That was a fine swing at some other pitch.",
    "Don't look at me. I only work here.",
  ],
  missesInARow: [
    "Take a breath. The ball's just as nervous.",
    "Somewhere in that bat there's a hit. Keep looking.",
    "We've got all day, and plenty of baseballs.",
    "Try waiting for it. It always shows up.",
  ],
  newLongest: [
    "That's your longest yet. I'll get the tape measure.",
    "Farther than any of the others. They'll be jealous.",
    "New personal best. Your old one had a good run.",
    "That's the one to beat now. Good luck to you.",
  ],
  faster: [
    "The pitches just got faster. That's a compliment.",
    "They're throwing harder now. You brought this on yourself.",
    "Quicker ones from here on. Hold on to your helmet.",
    "You've made the pitcher mad. Well done.",
  ],
} as const satisfies Record<string, readonly string[]>;

export type PracticeMoment = keyof typeof PRACTICE;
