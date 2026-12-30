/**
 * Hair that takes shape a few hairs at a time. It pauses often enough for a picture to be drawn in
 * between, since a whole head close by is too much work for one.
 */
export type Growing<T> = Generator<undefined, T>;
/** Single hairs between two pauses, about a millisecond on a phone. */
export const PAUSE = 100;

export const atOnce = <T>(growing: Growing<T>): T => {
  let step = growing.next();
  while (!step.done) step = growing.next();
  return step.value;
};

interface Work {
  growing: Growing<void>;
}
/** Grows everybody's hair, one head after the other, in the time that is left in each picture. */
export class Barber {
  private readonly waiting: Work[] = [];

  /** Calls `done` once it is finished, unless what this returns is called before that. */
  cut<T>(growing: Growing<T>, done: (grown: T) => void): () => void {
    const work: Work = {
      growing: (function* () {
        done(yield* growing);
      })(),
    };
    this.waiting.push(work);
    return () => {
      const at = this.waiting.indexOf(work);
      if (at >= 0) this.waiting.splice(at, 1);
    };
  }

  /** Goes on for about that many milliseconds. Returns whether there is more to do. */
  tend(milliseconds: number): boolean {
    const until = performance.now() + milliseconds;
    while (this.waiting.length > 0 && performance.now() < until)
      if (this.waiting[0].growing.next().done) this.waiting.shift();
    return this.waiting.length > 0;
  }
}
