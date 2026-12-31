export const isDocument: (file: string) => boolean;
export const whatToCheck: (files: string[]) => {
  docsOnly: boolean;
  packages: string[];
  unit: "none" | "all";
  integration: "none" | "changed" | "all";
  browser: boolean;
};
export const leftAfter: (
  files: string[],
) => ReturnType<typeof whatToCheck> & { phones: "extra" | "all" };
export const withUsers: (
  name: string,
  manifests?: Record<
    string,
    {
      name: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    }
  >,
) => string[];
