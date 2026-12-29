/** How far along opening the 3D picture is at each point, out of 1. */
export const LOADED = {
  people: 0.5,
  /** Nothing the picture waits for is left to download. */
  files: 0.65,
  shaders: 0.8,
  textures: 0.85,
} as const;

/** What the viewer reads meanwhile. Each is announced once, so keep them few. */
export const loadingWords = (progress: number): string =>
  progress < LOADED.files ? "Opening the ballpark…" : "Setting up the cameras…";
