/** The browser's offer to install the app, which Chrome and Edge make soon after a page opens. */
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
}

/** Undefined in an installed app, which has nothing left to offer. */
export type InstallWay = "prompt" | "iphone" | "steps";

let offer: InstallOffer | undefined;
let installed = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

/** Runs before the rest loads: the offer comes once and doesn't wait for a button. */
export const watchForInstall = (): void => {
  window.addEventListener("beforeinstallprompt", (event) => {
    // The button asks instead of the browser's own bar.
    event.preventDefault();
    offer = event as InstallOffer;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    offer = undefined;
    tell();
  });
};

export const onInstallChange = (listener: () => void): (() => void) => {
  const mode = window.matchMedia("(display-mode: standalone)");
  listeners.add(listener);
  mode.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    mode.removeEventListener("change", listener);
  };
};

/** No browser on an iPhone or iPad offers it. An iPad calls itself a Mac, but has a touch screen. */
const isIphone = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const installWay = (): InstallWay | undefined => {
  const { standalone } = navigator as Navigator & { standalone?: boolean };
  if (installed || standalone || window.matchMedia("(display-mode: standalone)").matches) return;
  if (offer) return "prompt";
  return isIphone() ? "iphone" : "steps";
};

/** Chrome on Android can tell, as the manifest names the app itself. Elsewhere nobody knows. */
export const isKnownInstalled = async (): Promise<boolean> => {
  const asked = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  const apps = await asked.getInstalledRelatedApps?.().catch(() => []);
  return !!apps?.length;
};

/** Opens the browser's window. Each offer works once; the browser may make another later. */
export const askToInstall = async (): Promise<void> => {
  const current = offer;
  offer = undefined;
  tell();
  await current?.prompt();
};
