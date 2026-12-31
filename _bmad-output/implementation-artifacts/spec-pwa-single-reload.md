---
title: Keep a PWA update to one reload
type: bugfix
created: 2026-12-31
status: done
baseline_commit: be4da64621adff7e8065e78808fd66ac6a16ca85
context: []
---

<frozen-after-approval>
## Intent
A disposable Chromium session using the production UI, its real update button and a local service worker produced two requested script reloads, one canceled navigation and one committed navigation per update. Keep a single owner for reload and stop the fallback after success. This does not establish why the player saw multiple launches.
## Boundaries
Keep the wait-for-consent model, preserve the save gate in RootLayout, avoid forcing other tabs to abandon games, keep first installation and offline fallback working. No change to production, app data or graphics.
## Cases
Given a waiting worker when the controller changes then request exactly one reload even after the timeout and later controller changes. Given a slow online update when the worker still waits then allow existing fallback. Given an offline failure then preserve the installed worker and allow retry.
</frozen-after-approval>
## Code Map and Tasks
Update src/shared/hooks/useServiceWorkerUpdate.ts and its tests to remove competing reload ownership. Exercise real update in e2e/tests/offline-sw.spec.ts. Add a patch note.
## Verification
Run focused Vitest in one worker and scoped ESLint and Prettier. Use CI for full checks.

## Incident evidence

The production deployment bb9cd31 was built from release a29bedd. A pending game document request pointed to the PWA plugin's React registration module, line 57. The failed rows did not establish their initiators. A synthetic handoff with the production UI requested two reloads. Delaying the new worker's response past four seconds produced three requests. Chromium canceled all but one in each case. Neither run established multiple completed launches, a GPU failure, or a gameplay worker fault.

## Acceptance

A successful update in a consenting tab must request and commit one reload. During a slow response, any earlier success must disarm the fallback. A second update must work. Normal startup, a declined update, a failed save and an update accepted in another tab must leave the current game in place. Offline failure must preserve the active worker and allow retry.

## Verification results

Chromium ran against the built app and its generated service worker on loopback with one test worker. Two triggers on the original build produced two requests for a normal update and three for a delayed response. Both runs completed one navigation. The new browser assertion failed on the original build. On the fixed build, two successive updates with navigation responses delayed by 5.4 seconds each produced one request and one committed load per update, with no cancellations. A separate run kept a declining tab on the same document. An unchanged worker caused no navigation.

All 34 focused hook and save-gate tests and the three offline service worker browser tests passed. Coverage includes takeover during both asynchronous fallback operations, a replacement worker, a failed message, an offline retry, an unchanged controller and a second tab. The exact cause of every observed startup remains unconfirmed.

## Review follow-up

An older tab could lose lazy modules when the new worker removed retired files. A seeded old SavesPage module failed to import offline after takeover. Keep retired hashed app scripts and styles for the original open clients and prune them on a later activation after those clients leave. The same two-tab browser test now imports the retired module offline without reloading. All three browser cases passed again.

## Suggested review order

1. Inspect registration and the handoff in src/shared/hooks/useServiceWorkerUpdate.ts.
2. Check races and retry cases in src/shared/hooks/useServiceWorkerUpdate.test.ts.
3. Review the two-tab browser assertions in e2e/tests/offline-sw.spec.ts.
