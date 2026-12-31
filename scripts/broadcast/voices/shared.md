# Check the shared announcers locally

The game still ships its recordings and local player. The optional configuration below replaces the two player entry points in a test or build. It leaves the announcer choice, captions, mixer, device storage alerts and service worker with Legends. Use a disposable checkout. Do not publish the private archives.

1. Build Core #16 with Node 24. Run `node scripts/voice-packs.mjs baseball 0.0.0 <Legends public/broadcast/booth> <empty packs directory>`. The version is only for this local check. Pack the voices workspace and each generated directory with `npm pack`.
2. Install all four tarballs in an empty private consumer with `npm install --offline --ignore-scripts` and their paths. In Legends, run `node scripts/broadcast/voices/check-shared.mjs <consumer> <new folder>`. This compares the seeded name lists, scripts, alternate order, every MP3 and the three download budgets. The new folder is a candidate for the site's `broadcast/booth/`.
3. After installing Legends dependencies, unpack only the code tarball in an empty `node_modules/@gumlark/blipit-voices` with `tar -xf <archive> --strip-components=1` from that directory. Leave the package files and lockfile unchanged.
4. Run `yarn vitest run --config scripts/broadcast/voices/shared.config.ts src/booth/recorded/recorded.test.ts src/booth/recorded/coverage.integration.test.ts`. Repeat with `--config packages/broadcast/vitest.config.ts` for the shipped player.
5. Run `yarn build:help` and `yarn vite build --config scripts/broadcast/voices/shared.config.ts`. Put the checked output from step 2 in the disposable build's `dist/broadcast/booth/`. Verify that the recorded chunk's source map includes the shared player and excludes the local engine. Run `yarn playwright test --project=desktop announcers-offline` and `yarn playwright test --project=broadcast broadcast-voices`.

Keep the same cache and URLs at cutover. Wait for owner-approved terms and available releases before pinning dependencies or removing any bundled files. The code and audio can have different versions. The three audio packs must come from the same release.
