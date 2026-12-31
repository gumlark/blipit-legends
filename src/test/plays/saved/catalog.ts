import type { Catalog } from "./wanted";

const parts = import.meta.glob<Catalog>("./catalog/*.ts", { eager: true, import: "CATALOG" });

/** The plays of all files in `catalog`, by the name of the file they are kept in. */
export const CATALOG: Catalog = {};
for (const part of Object.values(parts))
  for (const [name, wanted] of Object.entries(part)) {
    if (name in CATALOG) throw new Error(`Two files in catalog name their plays "${name}"`);
    CATALOG[name] = wanted;
  }
