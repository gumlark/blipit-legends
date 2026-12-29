/** How far along opening the 3D picture is at each point, out of 1. */
export const LOADED = {
  people: 0.5,
  /** Nothing the picture waits for is left to download. */
  files: 0.65,
  /** Shaders and textures. What is left is drawing it all once. */
  ready: 0.8,
  /** The rest is the game's own first picture, which takes the bar away. */
  drawn: 0.95,
} as const;

/**
 * What the viewer reads meanwhile; null while the code for it is on its way. A screen reader says
 * each once, so keep them few and all different.
 */
export const loadingWords = (progress: number | null): string => {
  if (progress === null) return "Getting the broadcast ready…";
  return progress < LOADED.files ? "Opening the ballpark…" : "Setting up the cameras…";
};
