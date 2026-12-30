export const checksFor: (files: string[]) => { types: string[]; tests: string[] };
export const splitTests: (
  tests: string[],
  slow?: Record<string, number>,
) => { now: string[]; later: string[] };
