import type { Sounding } from "../sounding";
import type { Lasting } from "../types";
import { PASSES, USUAL_FLIGHT } from "./pitchSounds";

/** How many times nearer the ball is as it goes by the plate than when it left the hand. */
const COMES_NEARER = 9;
/** The highest pitch left of the rushing air, far away and close by. Higher ones hurt the ears. */
const TONE = { far: 1300, near: 3400 };
/** Makes up for what the filter takes away. */
const MAKEUP = 1.3;
/** Straight pieces that the swell is drawn with. */
const PIECES = 24;

const nearAt = (along: number): number => 1 / (COMES_NEARER - (COMES_NEARER - 1) * along);

/**
 * The rushing air of a ball that comes closer: nearly nothing at first, then louder and brighter,
 * and at its loudest as the ball goes by. It is shaped as it plays, because in practice nobody
 * knows at the start how long the ball will take.
 */
export const startIncoming = (
  ctx: BaseAudioContext,
  options: {
    air: AudioBufferSourceNode;
    gain: number;
    destination: AudioNode;
    when: number;
    sounding: Sounding;
    seconds?: number;
  },
): Lasting => {
  const { air, gain, destination, when, sounding, seconds = USUAL_FLIGHT } = options;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  const swell = ctx.createGain();
  swell.gain.value = 0;
  tone.connect(swell).connect(destination);
  air.loop = true;
  const onEnd = () => {
    tone.disconnect();
    swell.disconnect();
  };
  sounding.start(air, { gain: gain * MAKEUP, destination: tone, when, onEnd });

  /** Since when it has been on its way as planned, how far along it was then, and when it is there. */
  let plan = { since: when, along: 0, there: when };
  const swellFor = (left: number): void => {
    const since = Math.max(ctx.currentTime, when);
    const share = (since - plan.since) / (plan.there - plan.since || 1);
    const along = plan.along + (1 - plan.along) * share;
    plan = { since, along, there: since + left };
    swell.gain.cancelScheduledValues(since);
    tone.frequency.cancelScheduledValues(since);
    for (let i = 0; i <= PIECES; i++) {
      const at = since + (left * i) / PIECES;
      const near = nearAt(along + ((1 - along) * i) / PIECES);
      const how = i === 0 ? "setValueAtTime" : "linearRampToValueAtTime";
      // Hardly to be noticed until it is close.
      swell.gain[how](i === 0 && along === 0 ? 0 : near ** 2, at);
      tone.frequency[how](TONE.far + (TONE.near - TONE.far) * near, at);
    }
    swell.gain.linearRampToValueAtTime(0, plan.there + PASSES);
    air.stop(plan.there + PASSES);
  };
  swellFor(seconds);
  return {
    lasts: (left) => {
      if (ctx.currentTime < plan.there) swellFor(Math.max(0, left));
    },
  };
};
