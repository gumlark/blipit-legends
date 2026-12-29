import * as React from "react";

import type { DecisionType } from "@feat/gameplay/context/decisionTypes";
import { useLocalStorage } from "usehooks-ts";

import { HelpText, HelpToggle } from "./styles";

/** What the answers try to do, what they can cost, and what no answer does. */
const helpFor = (decision: DecisionType): string | null => {
  if (decision.kind === "steal") {
    const next = decision.base === 0 ? "second" : "third";
    return `The runner tries for ${next} base on a pitch. Safe, and they are closer to scoring. Caught, and you lose the runner and get an out. If you skip or time runs out, they stay.`;
  }
  if (decision.kind === "ibb")
    return "The batter goes to first base for free, and your pitcher faces the next one. The risk is one more runner who can score. If you skip or time runs out, your pitcher faces this batter.";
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
          {text} Pausing stops the clock, and Decision Tuning can give you more time.
        </HelpText>
      )}
    </>
  );
};

export default DecisionHelp;
