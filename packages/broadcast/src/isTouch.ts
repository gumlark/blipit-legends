/** Phones and tablets. A laptop with a touch screen still has a mouse as its main pointer. */
export const isTouch = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/**
 * An iPhone or iPad. An iPad says that it is a Mac, and apps with a browser of their own can say
 * anything, so what only their browsers support counts too.
 */
export const isAppleTouch = (): boolean =>
  isTouch() &&
  (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ||
    (window.CSS?.supports?.("-webkit-touch-callout", "none") ?? false));
