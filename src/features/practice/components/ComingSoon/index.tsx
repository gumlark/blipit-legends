import * as React from "react";

import Icon from "@shared/components/Icon";
import { useLocalStorage } from "usehooks-ts";

import { Close, Note } from "./styles";

/** What practice leads to. Once closed it stays away on this device, from both kinds of practice. */
const ComingSoon: React.FunctionComponent = () => {
  const [closed, setClosed] = useLocalStorage("practiceComingSoonClosed", false);
  if (closed) return null;
  return (
    <Note role="note" data-testid="practice-coming-soon">
      <span>
        <strong>Coming soon:</strong> bat and pitch in real games.
      </span>
      <Close type="button" aria-label="Close this note" onClick={() => setClosed(true)}>
        <Icon name="close" size={16} />
      </Close>
    </Note>
  );
};

export default ComingSoon;
