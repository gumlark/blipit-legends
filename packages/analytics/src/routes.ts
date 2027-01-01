import type { PageFilter } from "./types";
// Vercel sees navigation before the router settles. Match the same templates the game
// reports, replacing every dynamic segment and discarding any unrecognized page.
const routes = [
  "/",
  "/game",
  "/game/league/:seasonGameId",
  "/teams",
  "/teams/new",
  "/teams/:teamId/edit",
  "/saves",
  "/credits",
  "/contact",
  "/exhibition/new",
  "/practice",
  "/practice/batting",
  "/practice/pitching",
  "/stats",
  "/stats/:teamId",
  "/stats/:teamId/players/:playerId",
  "/stats/players/:playerId",
  "/leagues",
  "/leagues/new",
  "/leagues/:seasonId",
  "/leagues/:seasonId/schedule",
  "/leagues/:seasonId/games/:seasonGameId",
  "/leagues/:seasonId/teams/:seasonTeamId",
  "/leagues/:seasonId/teams/:seasonTeamId/players/:playerId",
].map((path) => ({ path, pattern: new RegExp("^" + path.replace(/:\w+/g, "[^/]+") + "/?$") }));

export const publicRoute = (pathname: string) =>
  routes.find(({ pattern }) => pattern.test(pathname))?.path;
export function filterPages(
  location: Location,
  pageOf: (path: string) => string | undefined,
  canSend: () => boolean,
): PageFilter {
  return (event) => {
    if (!canSend() || event.type !== "pageview") return null;
    try {
      const url = new URL(event.url, location.origin);
      if (url.origin !== location.origin) return null;
      const page = pageOf(url.pathname);
      return page ? { type: "pageview", url: location.origin + page } : null;
    } catch {
      return null;
    }
  };
}
