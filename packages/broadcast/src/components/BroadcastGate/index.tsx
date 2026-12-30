import * as React from "react";

import { useMediaQuery } from "usehooks-ts";

import { openVisit, visitFailed } from "../../analytics/visit";
import { failureCause, failureReason, whyFailed } from "../../downloadProblem";
import { loadingWords } from "../../loading";
import { fetchCode } from "../../offline/fetchCode";
import type BroadcastStage from "../BroadcastStage";
import { StageFrame } from "../BroadcastStage/styles";
import LoadingPicture from "../LoadingPicture/index";
import { useBroadcastSettings } from "../settings";
import { TextButton } from "../shared.styles";
import { loadStage } from "./loadStage";
import { useSavedLooks } from "./useSavedLooks";

type Stage = typeof BroadcastStage;
type Props = Omit<React.ComponentProps<Stage>, "savedLooks"> & {
  /** Ids of the two teams. */
  teams: readonly [string, string];
  /** Ids of everyone on each side of this game. */
  players?: readonly [readonly string[], readonly string[]];
};

/** Reports a crash of the 3D view and passes it on to whoever handles it. */
class ReportCrash extends React.Component<
  React.PropsWithChildren,
  { crash: { error: unknown } | null; reported: boolean }
> {
  state = { crash: null as { error: unknown } | null, reported: false };
  static getDerivedStateFromError = (error: unknown) => ({ crash: { error } });
  componentDidCatch(error: unknown): void {
    visitFailed(failureReason(error), failureCause(error));
    this.setState({ reported: true });
  }
  render(): React.ReactNode {
    const { crash, reported } = this.state;
    // Throwing before the report went out would skip it.
    if (crash && reported) throw crash.error;
    return crash ? null : this.props.children;
  }
}

/**
 * Downloads the 3D view when it is first asked for. Unlike `React.lazy`, a failed download is
 * reported and can be tried again, so someone offline keeps their game in Classic.
 */
const BroadcastGate: React.FunctionComponent<Props> = ({ teams, players, ...props }) => {
  const savedLooks = useSavedLooks(teams, players);
  const [Loaded, setLoaded] = React.useState<Stage | null>(null);
  const [stageFailed, setStageFailed] = React.useState(false);
  /** The parent was told that there will be no picture. */
  const [refused, setRefused] = React.useState(false);
  const [{ watching }] = useBroadcastSettings();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  // The shared field stage ships with the app. Its 3D scene is still optional.
  // Retry with the field if the first visit could not fetch the TV picture.
  const picture = !props.showField && watching !== "radio";
  const report = React.useRef(props.onUnavailable);
  React.useLayoutEffect(() => (picture ? openVisit() : undefined), [picture]);
  React.useEffect(() => {
    report.current = props.onUnavailable;
  });
  React.useEffect(() => {
    if (Loaded || stageFailed) return;
    let wanted = true;
    setRefused(false);
    const available = picture ? fetchCode({ picture: true }) : Promise.resolve();
    available.then(
      () => {
        if (!wanted) return;
        return loadStage().then(
          (module) => wanted && setLoaded(() => module.default),
          (error: unknown) => {
            if (!wanted) return;
            visitFailed(failureReason(error), failureCause(error));
            setStageFailed(true);
          },
        );
      },
      (error: unknown) => {
        if (!wanted) return;
        const code = failureReason(error);
        visitFailed(code, failureCause(error));
        setRefused(true);
        report.current(whyFailed(error), code === "old_version");
      },
    );
    return () => {
      wanted = false;
    };
  }, [picture, Loaded, stageFailed]);
  if (stageFailed)
    return (
      <>
        <p role="alert">
          The game view didn&apos;t load, so your game is paused. Check your connection, then try
          again. If that doesn&apos;t help, reload the page.
        </p>
        <TextButton onClick={() => setStageFailed(false)}>Try again</TextButton>
      </>
    );
  if (!Loaded || !savedLooks) {
    if (!picture || refused) return null;
    // As large as the stage, so nothing on the page moves when that takes over. The page around it
    // is laid out by the stage's test id, for example on a sideways phone.
    return (
      <StageFrame
        $fills={false}
        aria-label="3D broadcast"
        aria-busy="true"
        data-testid="broadcast-stage"
        data-ready="false"
      >
        <LoadingPicture words={loadingWords(null)} reducedMotion={reducedMotion} />
      </StageFrame>
    );
  }
  return (
    <ReportCrash>
      <Loaded {...props} savedLooks={savedLooks} />
    </ReportCrash>
  );
};

export default BroadcastGate;
