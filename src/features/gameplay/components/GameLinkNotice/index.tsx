import * as React from "react";

import {
  EmptyStateAction,
  EmptyStateBody,
  EmptyStateRoot,
  EmptyStateTitle,
} from "@shared/components/EmptyState/styles";
import { Link, useLocation } from "react-router";

interface Props {
  title: string;
  body: string;
  children?: React.ReactNode;
}

/** A game or its entire season may be missing on this device. */
const GameLinkNotice = ({ title, body, children }: Props) => {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const description = React.useId();
  const { key } = useLocation();
  React.useEffect(() => heading.current?.focus(), [key]);

  return (
    <EmptyStateRoot>
      <EmptyStateTitle as="h1" ref={heading} tabIndex={-1} aria-describedby={description}>
        {title}
      </EmptyStateTitle>
      <EmptyStateBody id={description}>{body}</EmptyStateBody>
      <EmptyStateAction as={Link} to="/leagues">
        Go to Leagues
      </EmptyStateAction>
      {children}
    </EmptyStateRoot>
  );
};

export default GameLinkNotice;
