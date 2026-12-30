import { clapActs } from "./acts";
import { confetti, sunburst, wipe } from "./backdrop";
import { brightness, mix } from "./colors";
import { clamp, pop, smooth } from "./ease";
import { bend, blob, ink, lettering, type Part, type Point, stroke } from "./paint";
import type { Stage } from "./types";

/** Seconds the hands take to come together and to part again. */
const CLOSING = 0.17;
const OPENING = 0.2;
/** Longest wait between two claps, or between two of the organ's numbers. */
const PATIENCE = 3;
/** The beat when no organ sets one. */
const STEADY = 0.5;

const steadyClaps = (from: number, until: number): number[] =>
  Array.from({ length: Math.max(1, Math.floor((until - from) / STEADY)) }, (_, i) => from + (i + 1) * STEADY); // prettier-ignore

/** How far apart the hands are, 0 to 1, and how long ago they last met. */
export const handsAt = (
  claps: readonly number[],
  time: number,
): { apart: number; since: number } => {
  let apart = 1;
  let since = Infinity;
  for (const at of claps) {
    const ago = time - at;
    apart = Math.min(apart, smooth(clamp(ago < 0 ? -ago / CLOSING : ago / OPENING)));
    if (ago >= 0) since = Math.min(since, ago);
  }
  return { apart, since };
};

const FINGERS: readonly (readonly [Point, Point, Point])[] = [
  [[-34, -58], [-46, -118], [-40, -164]],
  [[-8, -66], [-12, -136], [-6, -190]],
  [[20, -64], [22, -132], [28, -180]],
  [[46, -50], [56, -102], [64, -142]],
]; // prettier-ignore

/** An open cartoon hand with its palm to the middle; `side` is -1 for the one on the left. */
const drawHand = ({ g, frame }: Stage, at: Point, side: -1 | 1, size: number): void => {
  const [primary, secondary] = frame.colors;
  const glove = mix(primary, "#ffffff", brightness(primary) < 0.35 ? 0.22 : 0);
  const cuff = brightness(secondary) > 0.9 ? "#ffd23f" : secondary;
  g.save();
  g.translate(...at);
  g.scale(-side * size, size);
  g.rotate(0.3);
  const fingers = FINGERS.map<Part>((points) => ({
    trace: bend(...points),
    color: glove,
    line: 36,
  }));
  ink(
    g,
    [
      { trace: blob([-52, 58], [52, 58], [62, 112], [-62, 112]), color: cuff },
      ...fingers,
      { trace: bend([44, 24], [92, -6], [98, -58]), color: glove, line: 40 },
      { trace: blob([-62, -66], [66, -66], [70, 74], [-58, 78]), color: glove },
    ],
    6,
  );
  const crease = mix(primary, "#000000", 0.35);
  stroke(g, crease, 5, bend([-34, 0], [0, 18], [38, 2]));
  stroke(g, crease, 5, bend([-28, 34], [0, 48], [30, 36]));
  g.restore();
};

/** Short strokes flying out from where the hands met. */
const drawSmack = ({ g }: Stage, [x, y]: Point, since: number, size: number): void => {
  const life = since / 0.26;
  if (life >= 1) return;
  for (let i = 0; i < 9; i++) {
    const turn = -Math.PI * (0.08 + (i / 8) * 0.84);
    const [along, up] = [Math.cos(turn), Math.sin(turn)];
    const from = (190 + life * 70) * size;
    const to = from + 60 * size * (1 - life);
    const ray = bend([x + along * from, y + up * from], [x + along * to, y + up * to], [x + along * to, y + up * to]); // prettier-ignore
    ink(g, [{ trace: ray, color: "#ffe066", line: 13 * (1 - life) + 2 }], 4);
  }
};

const CHEERS = ["CLAP ALONG!", "ALL TOGETHER!", "UPSTAIRS TOO!", "KEEP IT GOING!"];
/** Seconds each of the cheers is up. */
const CHEER = 3.2;

export const drawClap = (stage: Stage, time: number, duration: number): void => {
  const { g, wide, high, frame } = stage;
  const acts = clapActs(duration);
  const light = brightness(frame.colors[0]) < 0.5;
  sunburst(stage, time * 1.6, light ? ["#ff9f1c", "#ffc15e"] : ["#13315c", "#1d4e89"]);

  const started = time >= acts.start;
  const claps = frame.claps?.length ? frame.claps : steadyClaps(acts.start, acts.thanks);
  // The organist may finish early, and hands that wait for a clap that never comes look lost.
  const finished = Math.min(acts.thanks, claps.at(-1)! + PATIENCE);
  const done = time >= finished;
  const { apart, since } = started ? handsAt(claps, time) : { apart: 1, since: Infinity };
  const size = Math.min(high / 432, wide / 760) * 1.02;
  const middle: Point = [wide / 2, high * 0.76];
  const reach = (62 + 130 * apart) * size;
  drawSmack(stage, [middle[0], middle[1] - 10 * size], since, size);
  for (const side of [-1, 1] as const) drawHand(stage, [middle[0] + side * reach, middle[1]], side, size); // prettier-ignore
  if (done) confetti(stage, time - finished + 1);

  const cheer = Math.floor((time - acts.start) / CHEER);
  const words = !started ? "HANDS UP!" : done ? "THANK YOU!" : CHEERS[cheer % CHEERS.length]!;
  const bump = started && !done ? 1 + 0.06 * Math.exp(-9 * since) : pop(clamp(0.4 + time * 2.5));
  lettering(g, words, [wide / 2, high * 0.14], { size: 100, room: wide * 0.86, scale: bump });
  const wipeHalf = Math.min(0.35, duration * 0.03);
  wipe(stage, (time - acts.start + wipeHalf) / wipeHalf);
};
