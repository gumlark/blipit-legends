export const original = "https://blipit.net";
export const legends = "https://legends.blipit.net";

export function manifestFile(origin: string) {
  if (origin === original) return "original.webmanifest";
  if (origin === legends) return "legends.webmanifest";
  return null;
}

/** Both installs keep the same icons, scope, launch URL and root-relative identity. */
export function migrationManifests(base: object) {
  return {
    "original.webmanifest": {
      ...base,
      migrate_to: { id: legends + "/", install_url: legends + "/installwebapp" },
    },
    "legends.webmanifest": {
      ...base,
      migrate_from: [
        { id: original + "/", install_url: original + "/installwebapp", behavior: "suggest" },
      ],
    },
  };
}

/** The cache key must track the revision of the file actually served on this host. */
export function manifestEntries<T extends { url: string }>(origin: string, entries: T[]): T[] {
  const selected = manifestFile(origin);
  return entries.flatMap((entry) => {
    const path = new URL(entry.url, origin).pathname.slice(1);
    if (path === selected) return [{ ...entry, url: "manifest.webmanifest" }];
    if (path === "original.webmanifest" || path === "legends.webmanifest") return [];
    if (selected && path === "manifest.webmanifest") return [];
    return [entry];
  });
}
