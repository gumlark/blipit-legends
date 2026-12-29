import * as React from "react";

import Icon from "@shared/components/Icon";
import { useLocalStorage } from "usehooks-ts";

import { Close, Text, Tip } from "./styles";

/** One thing a newcomer needs to follow the first at-bat. It stays away once dismissed. */
const CountTip: React.FunctionComponent<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const [dismissed, setDismissed] = useLocalStorage("countTipDismissed", false);
  if (dismissed) return null;
  return (
    <Tip aria-label="Tip for new fans" data-testid="count-tip">
      <Text>
        <strong>New to baseball?</strong> The count says balls first, then strikes. At 3-2, one more
        ball is a walk and one more strike is an out.{" "}
        <a href="/help/baseball-basics/" target="_blank" rel="noreferrer">
          Baseball in five minutes
        </a>
      </Text>
      <Close
        type="button"
        aria-label="Dismiss tip"
        onClick={() => {
          setDismissed(true);
          onDismiss();
        }}
      >
        <Icon name="close" size={18} />
      </Close>
    </Tip>
  );
};

export default CountTip;
