import * as React from "react";

import { Button, Stack, Subject } from "./styles";
import { HOLD_SHORTCUT, MANAGER_SHORTCUT } from "./useManagerKeys";

type Props = { onBack: () => void; shortcuts: boolean };

export default function Help({ onBack, shortcuts }: Props) {
  const title = React.useRef<HTMLHeadingElement>(null);
  React.useLayoutEffect(() => title.current?.focus(), []);
  return (
    <Stack>
      <Subject tabIndex={-1} ref={title}>
        Manager help
      </Subject>
      <p>
        Play continues while Manager is live. Hold waits for the next pitch. Help and confirmations
        hold play while you read.
      </p>
      {shortcuts && (
        <p>
          <strong>Keyboard.</strong> {MANAGER_SHORTCUT} opens Manager. With focus in Manager,{" "}
          {HOLD_SHORTCUT} holds or resumes the next pitch. Escape goes back one step.
        </p>
      )}
      <p>
        <strong>Bat.</strong> Take lets the pitch go by. A short swing favors contact. A bunt can
        move a runner up at the cost of an out.
      </p>
      <p>
        <strong>Steal.</strong> A runner tries for the next open base. The percentage estimates the
        chance of arriving safely.
      </p>
      <p>
        <strong>Field.</strong> An intentional walk sends the batter to first. With the bases
        loaded, it gives up a run.
      </p>
      <p>
        <strong>Lineup.</strong> A substitute takes the outgoing player’s spot. The player who
        leaves cannot return.
      </p>
      <Button type="button" onClick={onBack}>
        Back
      </Button>
    </Stack>
  );
}
