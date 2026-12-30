# Legends analytics

This private TypeScript workspace shares the game and help site's host rules, anonymous tab and date accounting, consent choices, route templates and approved event context. The HTML entry script installs a deny-by-default filter and supplies the project, host and page metadata. The SDK owner lives in [BlipIt Core](https://github.com/gumlark/blipit-core/blob/main/docs/analytics.md).

```ts
import { startVisits } from "@blipit/analytics";

if (window.blipitVisitConfig) {
  window.webAnalyticsBeforeSend = startVisits(window, window.blipitVisitConfig);
}
```

Call once before loading either provider. Eligible visits expose `window.blipitReport`. The game connects the Core browser client to that reporter. This workspace never sends requests, loads recording code, tracks users across origins or includes real team, season or player IDs in URLs. The only supported route inputs are published help topics and game templates.

From the repository root run `yarn turbo run typecheck test:coverage --filter=@blipit/analytics`. Run `yarn vitest run src/shared/utils/visits.test.ts` for the public script integration. See [the reporting guide](../../docs/analytics.md) for visit definitions and verification.

## Moving to another address

`readCarried` and `takeCarried` take "Don't count me", a "No thanks" and the dates of past visits from the old address to the new one (`src/recover/`). They only ever make the new address more private, and a yes to recording is asked again.  Nothing is counted on the new address until the old one has answered (`beforeCounting`), and it is taken over once.
