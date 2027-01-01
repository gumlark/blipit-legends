/** Ballpark axes in metres, toward the daylight key used by the renderer.
 * The blue key at night is artificial fill, never the sun. */
export const DAYLIGHT = {
  day: [-0.62, 0.72, -0.16],
  sunset: [-0.78, 0.36, 0.2],
} as const;
