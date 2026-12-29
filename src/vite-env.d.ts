/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  /** From scripts/buildStamp.ts. */
  readonly VITE_APP_VERSION: string;
  readonly VITE_APP_SHA: string;
  /** The number of the pull request that a preview shows. Empty on every other site. */
  readonly VITE_APP_PULL_REQUEST: string;
}
