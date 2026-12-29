/** A page out of sight draws nothing, and must not wait for it. */
const NO_FRAME_MS = 100;

/** Waits until what was just rendered is on the screen, so that heavy work doesn't hold it back. */
export const afterPaint = (): Promise<void> =>
  new Promise((resolve) => {
    const giveUp = setTimeout(resolve, NO_FRAME_MS);
    requestAnimationFrame(() => {
      clearTimeout(giveUp);
      // A frame's callbacks run right before it is drawn.
      setTimeout(resolve);
    });
  });
