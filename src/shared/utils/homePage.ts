/**
 * The addresses whose front page is the sports picker. The server (middleware.ts) and the service
 * worker must agree, or an installed copy would open one page online and another offline.
 */
export const isHomeAddress = (hostname: string): boolean =>
  hostname === "blipit.net" || hostname === "staging.blipit.net";

export const HOME_PAGE = "/chooser/index.html";
