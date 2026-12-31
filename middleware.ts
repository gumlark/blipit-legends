/**
 * On blipit.net the front page is the sports picker (public/chooser/), and only the front page.
 * Everything else there stays the game: the way to move saved games, old links and sw.js.
 * A rewrite in vercel.json can't do this, because the game's own index.html answers "/" first.
 */
import { HOME_PAGE, isHomeAddress } from "./src/shared/utils/homePage";

export const config = { matcher: "/" };

export default function middleware(request: Request): Response {
  const url = new URL(request.url);
  const headers: Record<string, string> = isHomeAddress(url.hostname)
    ? { "x-middleware-rewrite": new URL(HOME_PAGE, url).toString() }
    : { "x-middleware-next": "1" };
  return new Response(null, { headers });
}
