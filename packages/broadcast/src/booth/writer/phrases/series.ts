/**
 * Kept for the playoffs. Nobody hears any of this in an ordinary game. Teams are "the visitors"
 * and "the home team", so that one recording of each sentence serves every season.
 */
import type { SeriesPlace } from "@feat/gameplay/context/seriesPlace";

type Round = SeriesPlace["round"];

const PLAYOFFS = [
  "Welcome to the playoffs, everybody. I'm Walt Brannigan, alongside Jim Calder.",
  "It's playoff baseball. I'm Walt Brannigan, with former catcher Jim Calder.",
  "Playoff baseball. Walt Brannigan and Jim Calder.",
];
export const WELCOME: Record<Round, string[]> = {
  semifinal: PLAYOFFS,
  league_final: PLAYOFFS,
  final: [
    "Welcome to the final, everybody. I'm Walt Brannigan, alongside Jim Calder.",
    "This is the final. Walt Brannigan and Jim Calder.",
    "{ifLastGame}It has all come down to this. I'm Walt Brannigan, with former catcher Jim Calder.",
  ],
};
export const GAME: Record<Round, string> = {
  semifinal: "This is game {number} of the semifinal.",
  league_final: "This is game {number} of the league final.",
  final: "This is game {number} of the final.",
};
export const STANDING = {
  tied: "The series is tied at {ahead}.",
  away: "The visitors lead the series, {ahead} {games} to {behind}.",
  home: "The home team leads the series, {ahead} {games} to {behind}.",
};
/** What a win would do, before the first pitch. */
export const STAKES = {
  title: {
    both: ["Whoever wins this one wins the championship."],
    away: ["One more win, and the visitors are the champions."],
    home: ["One more win, and the home team wins the championship."],
  },
  series: {
    both: ["The winner moves on. The other team goes home."],
    away: ["One more win, and the visitors take the series."],
    home: ["One more win, and the home team takes the series."],
  },
};
export const WELCOME_REPLY = [
  "I ironed a shirt for this one, Walt. Both sides.",
  "Everything counts a little more now. Even my handwriting's better.",
  "I got here so early, Walt, I had to wait for the birds.",
];
export const WELCOME_REPLY_FINAL = [
  "I didn't sleep, Walt. I just lay there and called pitches.",
  "I caught for a long time, and I never got to one of these. I'm going to look at everything.",
];
export const WELCOME_REPLY_LAST_GAME = [
  "One game, Walt. You can throw away the rest of the scorebook.",
  "I've got butterflies, and all I have to do is sit here.",
];

/** Going into what may be the last half-inning, with the team in the field ahead. */
export const THREE_OUTS_AWAY = {
  title: ["Three more outs, and they're the champions."],
  series: ["Three more outs, and the series is theirs."],
};
export const ONE_OUT_AWAY = {
  title: ["One more out, and they're the champions.", "They are one out away from a championship."],
  series: ["One more out, and the series is theirs.", "They are one out away from moving on."],
};

/** The moment it is won. Short, and then the crowd has it. */
export const WON: Record<Round, string[]> = {
  semifinal: [
    "They've done it! They win the series!",
    "It's all over! They're moving on!",
    "That's the series! They're moving on!",
  ],
  league_final: [
    "They've done it! They're going to the final!",
    "It's all over! They're going to the final!",
  ],
  final: [
    "They've done it! They are the champions!",
    "It's all over! They've won the championship!",
    "That's the championship! It's theirs!",
  ],
};
/** Once the noise has had its turn. */
export const AFTERWARDS = {
  title: [
    "Look at them. All those games, and they're the last team standing.",
    "They came in every day, and they put the work in, and now nobody can ever take it away.",
    "I have called a lot of ball games. I will never get tired of this one.",
  ],
  series: [
    "Look at them go. They get to keep playing.",
    "{ifLastGame}What a series. Neither side ever let up.",
  ],
};
export const AFTERWARDS_COLOR = {
  title: [
    "You dream about that in the backyard, Walt. You're eight, and you're the whole team.",
    "I'm not crying. It's the mustard.",
    "Grown men, jumping like kids. That's the best thing in this game.",
    "Let them have it, Walt. Don't say anything. Just let them have it.",
  ],
  series: [
    "That's all you ever want, Walt. One more day at the ballpark.",
    "Tip your cap to the other side, too. That's a long walk back to the clubhouse.",
    "Enjoy it. Then ice everything.",
  ],
};
export const AFTERWARDS_REPLY = {
  title: ["You said it, Jim.", "I wouldn't dare."],
  series: ["You said it, Jim."],
};
export const MUSTARD = AFTERWARDS_COLOR.title[1];
export const MUSTARD_REPLY = "Sure it is, Jim.";
/** The answer that only fits one remark. */
export const LET_THEM_HAVE_IT = AFTERWARDS_COLOR.title[3];

/** The series goes on. */
export const LAST_GAME_NEXT = ["So it all comes down to one last game."];
export const LAST_GAME_NEXT_COLOR = [
  "I'm not going home, Walt. I'll sleep right here.",
  "That's how it should be. One game, everything on it.",
];
/** The final is over, and so is the season. */
export const SEASON_SIGN_OFF = [
  "And that's our season. For Jim Calder, I'm Walt Brannigan. Thank you for spending it with us.",
];
