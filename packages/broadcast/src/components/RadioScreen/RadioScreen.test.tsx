import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";

import type { BoothLine } from "../../booth/types";
import RadioScreen from ".";

const words = { speaker: "play_by_play", text: "Ground ball to short." } as BoothLine;
type Props = React.ComponentProps<typeof RadioScreen>;
const ui = (props: Partial<Props>) => (
  <ThemeProvider theme={theme}>
    <RadioScreen
      caption={null}
      state="live"
      tooFast={false}
      reducedMotion={false}
      pregame={false}
      game={["Comets", "Otters"]}
      {...props}
    />
  </ThemeProvider>
);

describe("the radio screen", () => {
  it("enlarges the speaker and held transcript without repeating the call", () => {
    const { rerender } = render(ui({ caption: words }));
    const call = screen.getByTestId("radio-line");
    const speaker = call.previousElementSibling!;
    const standard = getComputedStyle(call).fontSize;
    rerender(ui({ caption: null, larger: true }));
    expect(screen.getByTestId("radio-line")).toBe(call);
    expect(call).toHaveTextContent(words.text);
    expect(getComputedStyle(call).fontSize).not.toBe(standard);
    expect(speaker).toHaveStyle({ fontSize: theme.fontSizes.display });
  });

  it("keeps the last words up through a pause in the talk", () => {
    const { rerender } = render(ui({ caption: words }));
    rerender(ui({ caption: null }));
    expect(screen.getByTestId("radio-line")).toHaveTextContent("Ground ball to short.");
  });

  it("drops old words when plays go by too fast to call, and says why it is quiet", () => {
    const { rerender } = render(ui({ caption: words }));
    rerender(ui({ caption: null, tooFast: true }));
    expect(screen.queryByTestId("radio-line")).toBeNull();
    expect(screen.getByText(/too fast to call/)).toBeInTheDocument();
  });

  it.each([
    ["live", "On the air"],
    ["paused", "Paused"],
    ["over", "Final"],
  ] as const)("says that a game is %s", (state, sign) => {
    render(ui({ state }));
    expect(screen.getByText(sign)).toBeInTheDocument();
  });
});
