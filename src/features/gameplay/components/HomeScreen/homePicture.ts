/** In `public/images/home/`, each with a `-phone` version. A first visit starts with the first. */
export const PICTURES = ["batter", "slide", "swing", "pitcher"] as const;
export type HomePicture = (typeof PICTURES)[number];

const KEY = "homePicture";

const nextPicture = (): HomePicture => {
  try {
    const last = PICTURES.findIndex((name) => name === localStorage.getItem(KEY));
    const next = PICTURES[(last + 1) % PICTURES.length];
    localStorage.setItem(KEY, next);
    return next;
  } catch {
    // Storage is blocked or full.
    return PICTURES[0];
  }
};

let chosen: HomePicture | undefined;

/** The next picture each time the app opens. It then stays, also on the way back from a game. */
export const homePicture = (): HomePicture => (chosen ??= nextPicture());
