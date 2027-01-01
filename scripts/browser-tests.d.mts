interface Suite {
  title: string;
  file: string;
  specs?: { title: string; file: string; tests: { projectName: string; status?: string }[] }[];
  suites?: Suite[];
}

export const listTests: (report: { suites: Suite[] }, only?: string) => string[];
export const toTryAgain: (report: { suites: Suite[]; errors: unknown[] }) => string[];
export const deal: (lines: string[], part?: string) => string[];
