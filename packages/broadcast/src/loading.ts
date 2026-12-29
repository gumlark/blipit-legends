/** How far along opening the 3D picture is at each point, out of 1. */
export const LOADED = {
  people: 0.5,
  /** Nothing the picture waits for is left to download. */
  files: 0.65,
  /** Shaders and textures. What is left is drawing it all once. */
  ready: 0.8,
} as const;

/** What the viewer reads meanwhile. Each is announced once, so keep them few. */
export const loadingWords = (progress: number): string =>
  progress < LOADED.files ? "Opening the ballpark…" : "Setting up the cameras…";
