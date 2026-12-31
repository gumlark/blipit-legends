export const FOLDERS: Record<string, { cwd: string; root: string }>;
export const isIntegration: (file: string) => boolean;
export const isLong: (file: string, seconds: number) => boolean;
export const listFiles: () => string[];
export const readSeconds: (files?: string[]) => Record<string, number>;
export const split: (seconds: Record<string, number>, count: number) => string[][];
export const vitestRuns: (
  args: readonly (string | undefined)[],
  seconds?: Record<string, number>,
) => Record<string, string[]>;
