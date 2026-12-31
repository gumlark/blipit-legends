# Shared BlipIt settings

Legends uses the published `@gumlark/blipit-config` presets with Node 24, ESLint 10, TypeScript 5.9 and Prettier 3. Update the exact package version in the root development dependencies and check the resulting lockfile.

## React lint rules

The shared preset registers React Hooks and checks both Hook placement and dependencies. Keep a single registration. The separate React rules come from `@ysknsid25/eslint-plugin-react`, an ESLint 10 compatible fork of `eslint-plugin-react`. The original 7.37.5 release declares support only through ESLint 9.

Keep the recommended React rules and the existing exceptions for the automatic JSX runtime and TypeScript props. The project also owns import ordering, service worker globals, test exceptions and package boundaries. Run `node --test scripts/ci/react-lint.test.mjs` to check a valid component and verify that common JSX and Hook mistakes still fail.

## TypeScript and formatting

The app extends the browser preset and keeps its ES2020 target. Workspaces use the shared ES2022 target. Use the browser preset for React workspaces and the neutral preset with explicit libraries elsewhere. Keep DOM types out of engine, physics and league. The Browserslist query in the root manifest controls browser support independently.

The Prettier entry point re-exports the shared options. Run `yarn format:check` before applying an update across the repository.
