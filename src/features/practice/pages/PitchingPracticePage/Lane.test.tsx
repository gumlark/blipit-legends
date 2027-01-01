import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import Lane from "./Lane";
import { AimCross, PitchMarks } from "./PitchMarks";

vi.mock("./PitchMarks", () => ({
  AimCross: vi.fn<typeof AimCross>(() => <g data-testid="aim" />),
  PitchMarks: vi.fn<typeof PitchMarks>(() => <g data-testid="finish" />),
}));

it("keeps the crossing but clears the old stroke before showing the next guide", () => {
  const aim = { x: 0.2, y: 0.4 },
    dot = { x: 0, y: -2.7 };
  const goal = { x: 0.5, y: -0.5, radius: 0.4 };
  const props = { ratio: 0.8, aim, dot, goal, guide: [dot, aim], line: [] };
  const { container, rerender } = render(
    <svg>
      <Lane {...props} />
    </svg>,
  );
  expect(container.querySelectorAll("circle")).toHaveLength(2);
  expect(container.querySelector("[data-testid=pitch-start]")?.parentElement).toHaveAttribute(
    "transform",
    "translate(0 0) scale(1.25 1)",
  );
  const ball = container.querySelector("image");
  expect(ball).toHaveAttribute("href", expect.stringMatching(/baseball\.webp|^data:image\/webp/));
  expect(ball).toHaveAttribute("width", "0.58");
  expect(ball).toHaveAttribute("height", "0.58");
  expect(Number(ball?.getAttribute("y")) + 0.29).toBeCloseTo(-dot.y);
  expect(vi.mocked(AimCross).mock.calls[0]![0].aim).toEqual(aim);
  expect(PitchMarks).not.toHaveBeenCalled();
  rerender(
    <svg>
      <Lane
        {...props}
        showAim={false}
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
  expect(container.querySelector('[data-testid="aim"]')).toBeNull();
  expect(vi.mocked(PitchMarks).mock.calls.at(-1)![0].last).toMatchObject({
    aim,
    spot: { x: -0.2, y: 0.6 },
    hit: true,
  });
  expect(container.querySelector('circle[r="0.6"]')).toHaveAttribute("stroke-dasharray");
  expect(container.querySelector('circle[r="0.4"]')).toHaveAttribute("cy", "0.5");
  expect(container.querySelectorAll("polyline")[1]).toHaveAttribute("points", "");
  rerender(
    <svg>
      <Lane {...props} flying />
    </svg>,
  );
  expect(container.querySelector('[data-testid="finish"]')).toBeNull();
  expect(container.querySelector("polyline")).toBeNull();
  expect(container.querySelectorAll("circle")).toHaveLength(1);
  expect(container.querySelector("image")).toBeNull();
});
