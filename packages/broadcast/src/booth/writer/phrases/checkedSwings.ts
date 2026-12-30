/**
 * A checked swing that the plate umpire couldn't judge, so he asked first or third base.
 * Said only when he asked: `{ifFirst}` and `{ifThird}` tell whom. The next pitch is about five
 * seconds away, so a question and its answer have to fit in that.
 */
export const ASKS = [
  "Checked swing.",
  "Did the bat go?",
  "{ifFirst}They'll check with first.",
  "{ifThird}They'll check with third.",
  "{ifFirst}The plate umpire asks first.",
  "{ifThird}The plate umpire asks third.",
];

/** Each names the base, because on a short clock nothing comes before it. */
export const YES = [
  "{ifFirst}First base says yes, that's a swing.",
  "{ifThird}Third base says yes, that's a swing.",
  "{ifFirst}Fist up at first. That's a strike.",
  "{ifThird}Fist up at third. That's a strike.",
];
export const NO = [
  "{ifFirst}First base says no swing.",
  "{ifThird}Third base says no swing.",
  "{ifFirst}Held up in time, says first base.",
  "{ifThird}Held up in time, says third base.",
];
export const YES_STRIKE_THREE = [
  "{ifFirst}First base says yes! Strike three!",
  "{ifThird}Third base says yes! Strike three!",
  "{ifFirst}Fist up at first! Strike three!",
  "{ifThird}Fist up at third! Strike three!",
];
export const NO_BALL_FOUR = [
  "{ifFirst}First base says no swing! Ball four!",
  "{ifThird}Third base says no swing! Ball four!",
  "Held up, and that's a walk!",
];

/** Color: Jim, who caught, on why anybody asks. */
export const WHY_ASK = [
  "{ifFirst}From first, you see the whole bat.",
  "{ifThird}From third, you see the whole bat.",
  "The plate umpire watches the ball, Walt.",
  "It's a bad angle from back there.",
  "Ask the one with the better seat.",
];
export const STRUCK_OUT_FROM_AFAR = [
  "Oh! Struck out from ninety feet away!",
  "You can't even argue! The one who got you is all the way over there!",
  // With strike three in the dirt he may be standing on first.
  "{ifOut}That's the longest walk back there is!",
];
