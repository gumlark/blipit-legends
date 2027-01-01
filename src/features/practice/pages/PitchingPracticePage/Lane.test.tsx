import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import Lane from "./Lane";

it("keeps the crossing but clears the old stroke before showing the next guide", () => {
  const aim = { x: 0.2, y: 0.4 },
    dot = { x: 0, y: -2.7 };
  const goal = { x: 0.5, y: -0.5, radius: 0.4 };
  const props = { aim, dot, goal, guide: [dot, aim], line: [] };
  const { container, rerender } = render(
    <svg>
      <Lane {...props} />
    </svg>,
  );
  expect(container.querySelectorAll("circle")).toHaveLength(2);
  rerender(
    <svg>
      <Lane
        {...props}
        last={{
          aim,
          requested: aim,
          command: aim,
          spot: { x: -0.2, y: 0.6 },
          kind: "slider",
          hit: true,
          goal: { x: 0, y: 0, radius: 0.6 },
          quality: 81,
          control: "mouse",
          line: [dot, aim],
        }}
      />
    </svg>,
  );
  expect(container.querySelector('[data-testid="pitch-crossing"]')).toHaveAttribute(
    "transform",
    "translate(-0.2 -0.6)",
  );
  expect(container.querySelector('circle[r="0.6"]')).toHaveAttribute("stroke-dasharray");
  expect(container.querySelector('circle[r="0.4"]')).toHaveAttribute("cy", "0.5");
  expect(container.querySelectorAll("polyline")[1]).toHaveAttribute("points", "");
  rerender(
    <svg>
      <Lane {...props} flying />
    </svg>,
  );
  expect(container.querySelector("polyline")).toBeNull();
  expect(container.querySelectorAll("circle")).toHaveLength(1);
});
