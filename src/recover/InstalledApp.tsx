import * as React from "react";

const isIphone = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** An installed app keeps opening the address that it was installed from, so it needs replacing. */
const InstalledApp: React.FunctionComponent<{ oldHost: string }> = ({ oldHost }) => (
  <section>
    <h2>Did you install BlipIt from {oldHost}?</h2>
    <p>That app keeps opening the old address. To replace it:</p>
    <ol>
      <li>Install BlipIt again from the home page here.</li>
      {isIphone() && (
        <li>
          On an iPhone the new app starts empty. Save a backup file in the old app, then open that
          file in the new one, under Settings.
        </li>
      )}
      <li>Open the new app and check that your games are there.</li>
      <li>Only then remove the old app. If you are asked about its data, keep the data.</li>
    </ol>
  </section>
);
export default InstalledApp;
