import { between, pick, seedOf } from "../renderer/ballpark/variety";
import { meterActs } from "./acts";
import { confetti, sunburst } from "./backdrop";
import { mix } from "./colors";
import { clamp, pop, ramp, smooth } from "./ease";
import { bend, fill, INK, ink, lettering, oval, type Point } from "./paint";
import type { Stage } from "./types";

const SEGMENTS = 13;
const GREEN = 6;
const AMBER = 10;
/** Where the needle gets to before people run out of breath, and where it sags to. */
const FIRST = 0.6;
const SAG = 0.44;

/** How high the needle is, 0 to 1. Nothing really listens: it goes where a good show takes it. */
export const loudnessAt = (time: number, duration: number): number => {
  const { start, again, top } = meterActs(duration);
  if (time <= start) return 0;
  const tired = start + (again - start) * 0.72;
  const rise = FIRST * smooth(ramp(time, start, tired));
  const sag = (FIRST - SAG) * smooth(ramp(time, tired, again));
  const push = (1 - SAG) * smooth(ramp(time, again, top));
  const shiver = 0.022 * Math.sin(time * 19) + 0.014 * Math.sin(time * 31);
  return clamp(rise - sag + push + shiver * ramp(time, start, start + 0.5) - 0.03);
};

const colorOf = (segment: number): string =>
  segment < GREEN ? "#37c871" : segment < AMBER ? "#ffc53d" : "#ff4d4d";

const arc =
  ([x, y]: Point, radius: number, from: number, to: number) =>
  (g: CanvasRenderingContext2D): void => {
    g.beginPath();
    g.arc(x, y, radius, from, to);
  };

/** The needle's way from flat left to flat right. */
const turnAt = (share: number): number => Math.PI * (1 + share);

const drawDial = ({ g }: Stage, pivot: Point, radius: number, level: number): void => {
  fill(g, INK, oval(pivot[0], pivot[1], radius * 1.24));
  const thick = radius * 0.24;
  g.lineCap = "butt";
  g.lineWidth = thick;
  for (let i = 0; i < SEGMENTS; i++) {
    const lit = level * SEGMENTS > i;
    g.strokeStyle = colorOf(i);
    g.globalAlpha = lit ? 1 : 0.24;
    arc(pivot, radius, turnAt((i + 0.07) / SEGMENTS), turnAt((i + 0.93) / SEGMENTS))(g);
    g.stroke();
  }
  g.globalAlpha = 1;
  const turn = turnAt(level);
  const tip: Point = [pivot[0] + Math.cos(turn) * radius, pivot[1] + Math.sin(turn) * radius];
  ink(g, [{ trace: bend(pivot, pivot, tip), color: "#ffffff", line: radius * 0.055 }], 5);
};

export const drawMeter = (stage: Stage, time: number, duration: number): void => {
  const { g, wide, high, frame } = stage;
  const acts = meterActs(duration);
  const level = loudnessAt(time, duration);
  const over = time - acts.top;
  // Warms up slowly, by the clock and not by the shivering needle: a wall of light must not flicker.
  const heat = smooth(ramp(time, acts.again, acts.top));
  sunburst(stage, time * 1.8, [mix("#3a1d6e", "#c81d4e", heat), mix("#5a2ea6", "#e8416f", heat)]);

  // The loudest crowds shake the picture.
  const shake = Math.max(0, level - 0.6) * 9;
  g.save();
  g.translate(Math.sin(time * 47) * shake, Math.cos(time * 39) * shake);
  const radius = Math.min(high * 0.5, wide * 0.34);
  const pivot: Point = [wide / 2, high * 0.95];
  drawDial(stage, pivot, radius, level);
  const peak = between(98, 112, pick(seedOf(frame.seed), 0, 75));
  const reading = Math.round(between(58, peak, level));
  lettering(g, `${reading} dB`, [pivot[0], pivot[1] - radius * 0.2], {
    size: radius * 0.34,
    room: radius * 1.1,
    color: colorOf(Math.floor(level * SEGMENTS)),
  });
  g.restore();
  if (over >= 0) confetti(stage, over + 0.8);

  const words =
    time < acts.start
      ? "HOW LOUD ARE YOU?"
      : over >= 0
        ? "THAT IS LOUD!"
        : time >= acts.again
          ? "LOUDER!"
          : level > SAG && time > acts.start + (acts.again - acts.start) * 0.75
            ? "IS THAT ALL?"
            : "MAKE SOME NOISE!";
  lettering(g, words, [wide / 2, high * 0.13], {
    size: 96,
    room: wide * 0.9,
    scale:
      time < acts.start
        ? pop(clamp(0.4 + time * 2.5))
        : 1 + 0.05 * Math.abs(Math.sin(time * 9)) * level,
  });
};
