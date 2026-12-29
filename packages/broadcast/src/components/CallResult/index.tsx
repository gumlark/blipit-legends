import * as React from "react";

import { useGameContext } from "@feat/gameplay/context/index";

import { ResultText } from "./styles";

/** Pitches for which a result stays up. */
const SHOWN_FOR = 1;

/**
 * What the manager decided and how it turned out. The game state it reads waits for the picture,
 * so this never gives a play away. The live region stays mounted, or the text wouldn't be read out.
 */
const CallResult: React.FunctionComponent = () => {
  const { managerCallResult: result, pitchKey, managerCall, gameOver } = useGameContext();
  // Once the next decision is made, the last one would only be taken for its result.
  const recent = result && !managerCall && !gameOver && pitchKey - result.pitchKey <= SHOWN_FOR;
  return (
    <div role="status">
      {recent && <ResultText data-testid="manager-call-result">{result.text}</ResultText>}
    </div>
  );
};

export default CallResult;
