import * as React from "react";

import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";

type Props = {
  /** What is missing from the page, such as "Your teams". */
  what: string;
};

/** Takes the place of a list that couldn't be read, which isn't the same as an empty one. */
const CouldNotRead: React.FunctionComponent<Props> = ({ what }) => (
  <div role="alert" data-testid="could-not-read">
    <EmptyState
      panel
      icon={<Icon name="warning" size={40} />}
      title={`${what} could not be read`}
      body="What is saved on this device can't be opened right now."
      actionLabel="Try again"
      onAction={() => window.location.reload()}
    />
  </div>
);

export default CouldNotRead;
