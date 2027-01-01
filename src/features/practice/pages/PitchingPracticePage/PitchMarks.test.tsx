import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { PitchMarks } from "./PitchMarks";

it("connects the aim to a crossing below and left of it on the mound view", () => {
  const aim = { x: -0.5, y: -0.5 };
  const spot = { x: -0.8, y: -1 };
  const { container } = render(
    <svg>
      <PitchMarks last={{ aim, spot, hit: false }} />
    </svg>,
  );
  const connector = container.querySelector("line");
  expect(connector).toHaveAttribute("x1", "-0.5");
  expect(connector).toHaveAttribute("y1", "0.5");
  expect(connector).toHaveAttribute("x2", "-0.8");
  expect(connector).toHaveAttribute("y2", "1");
  expect(screen.getByTestId("pitch-crossing")).toHaveAttribute("transform", "translate(-0.8 1)");
});
