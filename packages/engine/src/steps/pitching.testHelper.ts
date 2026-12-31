import { expect } from "vitest";

export const between = (value: number, low: number, high: number) => {
  expect(value).toBeGreaterThan(low);
  expect(value).toBeLessThan(high);
};
export const share = <T>(list: readonly T[], want: (one: T) => boolean) =>
  list.filter(want).length / list.length;
