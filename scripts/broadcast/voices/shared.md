# Shared announcers

Legends uses `@gumlark/blipit-voices` for the recording library, playback and saved audio. Legends owns the announcer choice, captions, mixer, storage alerts and service worker. The mixer applies the volume once. The player receives a mute switch.

The three GPL-3.0-only baseball packs supply the lines, names and alternate takes. The install script combines their lists at `broadcast/booth/` and checks any existing audio at those URLs before copying missing files. Keep the same cache and URLs for players with saved recordings. A different recording needs a new filename.

The generated directory is ignored by Git. Run `node scripts/broadcast/voices/install-recordings.mjs` to restore it when reusing installed dependencies. CI does this on cache hits. See the [Core recording guide](https://github.com/gumlark/blipit-core/tree/35c2c86de83cbc1cd4bf9de741ff42b52aea2244/packages/voices/recorded/baseball) for recording and publishing.

## Verify an update

1. Pin the player and each changed pack separately. Install dependencies with the repository's Yarn version. Use Node 24 for the following checks.
2. Run `node scripts/broadcast/voices/check-shared.mjs . <new-folder> --published` from the repository root. Use a new scratch directory outside the checkout. This checks the seeded name lists, both manifests, alternate order, every recording and all three download budgets against the installed game files.
3. Run `yarn vitest run --config packages/broadcast/vitest.config.ts src/booth/recorded/recorded.test.ts src/booth/recorded/coverage.integration.test.ts`.
4. Build the game and run `yarn playwright test --project=desktop announcers-offline` and `yarn playwright test --project=broadcast broadcast-voices` against the production build.

For an unpublished rehearsal, install the code and three private GPL pack tarballs into an empty test project. Pass that project as the first argument to the checker and omit `--published`.
