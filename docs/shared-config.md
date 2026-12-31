# Adopting shared BlipIt settings

Legends uses Node 24 in development and CI. Keep the same formatting, browser support and package boundaries when adopting `@gumlark/blipit-config`.

## Check compatibility before changing the lockfile

The 0.13.2 release requires ESLint 10 even if a project imports only the formatting preset. Legends uses ESLint 9.39.4 with `eslint-plugin-react` 7.37.5. That plugin declares support through ESLint 9. The separate Hooks plugin supports ESLint 10 starting with a newer release than the installed 7.0.1.

Prefer a shared release tested with both ESLint majors. Check the matching `@eslint/js` recommended rules and plugin peer requirements on each major. If changing React plugins instead, compare the effective rules on representative TSX files and confirm that invalid examples still fail. Include missing list keys, duplicate props, unknown DOM properties, unsafe links and conditional Hooks.

## Preserve project settings

- **Formatting.** The shared Prettier options match all eight local values. Check for an empty formatting diff before removing the local copy.
- **TypeScript.** Keep the app target at ES2020 and the workspace targets at ES2022. Preserve each package's libraries, aliases and ambient types. The shared base adds isolated module, casing, switch fallthrough and emit checks. Run the app, package and browser test type checks.
- **Browser support.** The shared browser preset sets TypeScript libraries and JSX. Keep the existing Browserslist query and exclude DOM types from the engine, physics and league packages.
- **Lint.** Retain the React recommended rules and existing project overrides, import ordering, service worker globals, test exceptions and package boundaries. The shared preset treats missing Hook dependencies as errors. Review any new findings individually.

Verify a clean immutable install, lint, formatting, type checks, unit tests and production build before requesting review.
