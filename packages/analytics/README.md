# Legends analytics

This private TypeScript workspace shares the game and help site's host rules, anonymous tab and date accounting, consent choices, route templates and approved event context. The HTML entry script installs a deny-by-default filter and supplies the project, host and page metadata. The SDK owner lives in [BlipIt Core](https://github.com/gumlark/blipit-core/blob/main/docs/analytics.md).

```ts
import { startVisits } from "@blipit/analytics";

if (window.blipitVisitConfig) {
  window.webAnalyticsBeforeSend = startVisits(window, window.blipitVisitConfig);
}
```

Call once before loading either provider. Eligible visits expose `window.blipitReport`. The game connects the Core browser client to that reporter. After an OK it also keeps one player ID in a cookie for blipit.net and its subdomains (`src/choice.ts`). [Browser profiles](../../docs/analytics.md#browser-profile-release-checklist) are disabled. Once released, only a current shared OK with a valid cookie ID qualifies. This workspace never sends requests, loads recording code or includes real team, season or player IDs in URLs. The only supported route inputs are published help topics and game templates.

From the repository root run `yarn turbo run typecheck test:coverage --filter=@blipit/analytics`. Run `yarn vitest run src/shared/utils/visits.test.ts` for the public script integration. See [the reporting guide](../../docs/analytics.md) for visit definitions and verification.
