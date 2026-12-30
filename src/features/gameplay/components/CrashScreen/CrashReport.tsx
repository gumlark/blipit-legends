import * as React from "react";

import { ActionButton, Report, Result, Summary, Text } from "./styles";

interface Props {
  report: string;
}

/** Copies a crash report, after a look at it for whoever wants one. */
const CrashReport: React.FunctionComponent<Props> = ({ report }) => {
  const [result, setResult] = React.useState("");
  const details = React.useRef<HTMLDetailsElement>(null);
  const text = React.useRef<HTMLPreElement>(null);

  const handleCopy = async () => {
    // Said again after a second press.
    setResult("");
    try {
      await navigator.clipboard.writeText(report);
      setResult("Copied. Paste it into your message or the form.");
    } catch {
      details.current!.open = true;
      window.getSelection()?.selectAllChildren(text.current!);
      setResult("It could not be copied by itself. The report is marked below, so copy it there.");
    }
  };

  return (
    <div data-testid="crash-report">
      <ActionButton type="button" $variant="secondary" onClick={() => void handleCopy()}>
        Copy crash report
      </ActionButton>
      <Result role="status">{result}</Result>
      <details ref={details}>
        <Summary>See the report</Summary>
        <Text>
          It says what went wrong, where, and in which browser. It holds no teams, players or saves,
          and is not sent by itself.
        </Text>
        <Report ref={text} tabIndex={0} role="region" aria-label="Crash report">
          {report}
        </Report>
      </details>
    </div>
  );
};

export default CrashReport;
