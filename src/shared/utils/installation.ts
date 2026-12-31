/** One build can serve several hosts. Never infer a staging install from a URL parameter. */
export const LEGENDS_STAGING = "staging.legends.blipit.net";

export function nextInstall(hostname: string) {
  if (hostname === "next.blipit.net")
    return { name: "Next Original", manifest: "/next.webmanifest" };
  if (hostname === "next.legends.blipit.net")
    return { name: "Next Legends", manifest: "/next-legends.webmanifest" };
  return undefined;
}

export function installIdentity(hostname = location.hostname) {
  const preview = nextInstall(hostname);
  if (!preview && hostname !== LEGENDS_STAGING) return;
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = preview?.manifest ?? "/staging.webmanifest";
  let apple = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
  if (!apple) {
    apple = document.createElement("meta");
    apple.name = "apple-mobile-web-app-title";
    document.head.appendChild(apple);
  }
  apple.content = preview?.name ?? "Staging Legends";
  document.title = pageTitle(document.title, hostname);
}

export function pageTitle(title: string, hostname = location.hostname) {
  if (nextInstall(hostname))
    return title.startsWith(hostname + " · ") ? title : hostname + " · " + title;
  return hostname === LEGENDS_STAGING && !title.startsWith("Staging · ")
    ? "Staging · " + title
    : title;
}
