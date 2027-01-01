/** One build can serve several hosts. Never infer a staging install from a URL parameter. */
export const LEGENDS_STAGING = "staging.legends.blipit.net";

// Both staging hosts carry test data. Only the Legends subdomain changes manifest.
export const isStagingHost = (hostname: string) =>
  hostname === LEGENDS_STAGING || hostname === "staging.blipit.net";

export function installIdentity(hostname = location.hostname) {
  if (hostname !== LEGENDS_STAGING) return;
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = "/staging.webmanifest";
  let apple = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
  if (!apple) {
    apple = document.createElement("meta");
    apple.name = "apple-mobile-web-app-title";
    document.head.appendChild(apple);
  }
  apple.content = "Staging Legends";
  document.title = pageTitle(document.title, hostname);
}

export function pageTitle(title: string, hostname = location.hostname) {
  return hostname === LEGENDS_STAGING && !title.startsWith("Staging · ")
    ? "Staging · " + title
    : title;
}
