import * as React from "react";

import type { DecisionType } from "@feat/gameplay/context/decisionTypes";
import { useLocalStorage } from "usehooks-ts";

import { HelpText, HelpToggle } from "./styles";

/** What the answers try to do, what they can cost, and what no answer does. */
const helpFor = (decision: DecisionType): string | null => {
  if (decision.kind === "steal") {
    const next = decision.base === 0 ? "second" : "third";
    return `The runner tries to reach ${next} base on a pitch. If it works, they are a base closer to scoring. If they are caught, you lose the runner and get an out. Skip, or let the time run out, and the runner doesn't try.`;
  }
  if (decision.kind === "ibb")
    return "The batter goes to first base for free, and your pitcher faces the next one instead. The risk is one more runner who can score. Skip, or let the time run out, and your pitcher faces this batter.";
  return null;
};

/** Optional, and remembered: ten seconds are short for somebody who has to open it every time. */
const DecisionHelp: React.FunctionComponent<{ decision: DecisionType }> = ({ decision }) => {
  const [open, setOpen] = useLocalStorage("decisionHelpOpen", false);
  const id = React.useId();
  const text = helpFor(decision);
  if (!text) return null;
  return (
    <>
      <HelpToggle
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide the risks" : "What are the risks?"}
      </HelpToggle>
      {open && (
        <HelpText id={id} data-testid="decision-help">
          {text} Pausing the game stops the clock.
        </HelpText>
      )}
    </>
  );
};

export default DecisionHelp;
