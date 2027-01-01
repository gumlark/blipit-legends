import { screen } from "@testing-library/react";
import { expect } from "vitest";

/** A full backup belongs in recovery. Individual teams, players, games and history stay local. */
export const expectNoFileTransfer = () => {
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(document.querySelector("a[download]")).toBeNull();
  for (const role of ["button", "link", "textbox"])
    expect(screen.queryAllByRole(role, { name: /import|export|json|paste/i })).toHaveLength(0);
};
