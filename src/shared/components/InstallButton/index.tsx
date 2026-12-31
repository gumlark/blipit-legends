import * as React from "react";
import { createPortal } from "react-dom";

import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import BackupLink from "@shared/components/BackupLink";
import ModalShell from "@shared/components/ModalShell";
import { sendEvent } from "@shared/utils/analytics";
import { askToInstall, installWay, isKnownInstalled, onInstallChange } from "@shared/utils/install";
import { nextInstall } from "@shared/utils/installation";

import { Install, Text } from "./styles";

/** Installs the app, or says how in a browser that can't be asked. Gone once it is installed. */
const InstallButton: React.FunctionComponent = () => {
  const way = React.useSyncExternalStore(onInstallChange, installWay);
  const [explains, setExplains] = React.useState(false);
  const [already, setAlready] = React.useState(false);
  // The offer is used up while the browser's window is still open.
  const asking = React.useRef(false);

  const press = async () => {
    if (!way || asking.current) return;
    sendEvent("install_pressed", { way });
    asking.current = true;
    try {
      if (way === "prompt") return await askToInstall();
      setAlready(await isKnownInstalled());
      setExplains(true);
    } catch {
      setExplains(true); // The browser took its offer back.
    } finally {
      asking.current = false;
    }
  };

  if (!way) return null;
  const preview = nextInstall(location.hostname);
  const label = preview ? "Install " + preview.name + " · " + location.hostname : "Install BlipIt";
  return (
    <>
      <Install
        type="button"
        aria-label={label}
        title={label}
        data-testid="home-install-button"
        onClick={() => void press()}
        {...SHOWN_IN_RECORDINGS}
      >
        {preview ? "Install " + preview.name : "Install"}
      </Install>
      {explains &&
        createPortal(
          <ModalShell open title={label} onClose={() => setExplains(false)}>
            {already ? (
              <Text>
                BlipIt is already installed on this device. Open it from your Home screen or your
                list of apps.
              </Text>
            ) : way === "iphone" ? (
              <>
                <Text>Open BlipIt like any other app, without the browser around it.</Text>
                <Text>
                  Open this page in Safari, tap <b>Share</b> (the square with an arrow pointing up),
                  then <b>Add to Home Screen</b>. If you don’t see Share, tap <b>…</b> first.
                </Text>
                <Text>
                  The app starts without the teams and games you have here. To bring them along,
                  make a backup first: <BackupLink />
                </Text>
              </>
            ) : (
              <>
                <Text>Open BlipIt like any other app, without the browser around it.</Text>
                <Text>
                  Look for <b>Install</b>, <b>Add to Home screen</b> or <b>Add to Dock</b> in your
                  browser’s menu or address bar. Not every browser has it.
                </Text>
                <Text>
                  Is BlipIt already installed? Then your browser doesn’t offer it again. Open it
                  from your Home screen or your list of apps.
                </Text>
              </>
            )}
          </ModalShell>,
          document.body,
        )}
    </>
  );
};

export default InstallButton;
