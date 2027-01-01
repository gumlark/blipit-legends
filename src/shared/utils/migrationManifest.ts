const pairs = [
  { from: "https://blipit.net", to: "https://legends.blipit.net", prefix: "" },
  {
    from: "https://staging.blipit.net",
    to: "https://staging.legends.blipit.net",
    prefix: "stage-",
  },
] as const;

export function migrationSite(origin: string) {
  const pair = pairs.find(({ from, to }) => origin === from || origin === to);
  if (!pair) return null;
  const source = origin === pair.from;
  return {
    pair,
    source,
    file: pair.prefix + (source ? "original" : "legends") + ".webmanifest",
    // The staging game switches the destination's manifest after the HTML loads.
    manifest: pair.prefix && !source ? "staging.webmanifest" : "manifest.webmanifest",
  };
}

export const variantFiles = pairs.flatMap(({ from, to }) => [
  migrationSite(from)!.file,
  migrationSite(to)!.file,
]);

/** Preserve each game's existing launch identity and keep related apps in the same pair. */
export function migrationManifests(live: object, staging: object) {
  const files: Record<string, object> = {};
  for (const { from, to, prefix } of pairs) {
    const origin = migrationSite(from)!;
    const destination = migrationSite(to)!;
    const related = [from, to].map((site) => ({
      platform: "webapp",
      url: site + "/" + migrationSite(site)!.manifest,
    }));
    files[origin.file] = {
      ...live,
      related_applications: related,
      migrate_to: { id: to + "/", install_url: to + "/installwebapp" },
    };
    files[destination.file] = {
      ...(prefix ? staging : live),
      related_applications: related,
      migrate_from: [{ id: from + "/", install_url: from + "/installwebapp", behavior: "suggest" }],
    };
  }
  return files;
}

export function manifestPaths(origin: string) {
  const site = migrationSite(origin);
  if (!site) return [];
  return site.pair.prefix
    ? ["manifest.webmanifest", "staging.webmanifest"]
    : ["manifest.webmanifest"];
}

/** Use the generated file's revision for every URL an installed app on this host may request. */
export function manifestEntries<T extends { url: string }>(origin: string, entries: T[]): T[] {
  const site = migrationSite(origin);
  const paths = manifestPaths(origin);
  return entries.flatMap((entry) => {
    const path = new URL(entry.url, origin).pathname.slice(1);
    if (path === site?.file) return paths.map((url) => ({ ...entry, url }));
    if (variantFiles.includes(path) || paths.includes(path)) return [];
    return [entry];
  });
}
