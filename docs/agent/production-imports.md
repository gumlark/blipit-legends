# Production imports and tree shaking

## Player goal

Keep the home screen light and let watched, skipped and practice games start with their required physics. Preserve offline play, optional 3D, retries and seeded results.

## BMAD plan

1. Reproduce Cut release’s Build it step with a clean Node 24 production build. Group warnings by output, module and importing path. Trace the app, workers and service worker separately.
2. Inspect optimized modules and exports, barrel imports, package metadata and initialization. Distinguish eliminated code from deferred or duplicated code. Change only proven redundant edges or avoidable retention. Preserve registrations, styles and cache coverage.
3. Guard the affected boundaries in tests. Compare clean build logs, startup and lazy dependencies, raw and compressed bytes and examples of removed and required code. Require zero dynamic import warnings. Exercise game, practice and offline flows.

No release changes, warning filters, chunk overrides, blanket side effect assumptions, gameplay changes or planner lifecycle work.
