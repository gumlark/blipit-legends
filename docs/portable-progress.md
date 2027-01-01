# Portable Legends progress

Use Settings outside a live game, then Back up or restore progress. The recovery page is a separate HTML entry at /recover/. It starts no game, seeds no teams, offers no new service worker and contains no analytics or recording. It has its own precached document for existing offline installations.

## File format and address rollout

Legends writes and accepts binary .blipit files through @gumlark/blipit-saves. The stamp is legends, progress, schema 1. Only the window-to-window handoff uses the separate string protocol. The same record and preference validation, duplicate detection and verified-copy requirements apply to both paths. Team and single-game tools cannot replace a whole profile.

Keep the current production and staging addresses available. Rehearse opt-in transfer between staging origins first. Test browser, installed app, offline launch, interrupted copy and return to the original device. Do not redirect a player away from the only origin that can read their records. An address change requires matched recovery builds, explicit confirmation, a verified destination and separate owner approval. Leave the original recovery page reachable.

## What travels

The versioned Legends envelope carries all 13 app collections, their schema versions and selected game preferences. This includes the active engine's games and events, rosters, seasons, career records, broadcast preferences, the current tab's pending games, and unsaved teams (`teamDraft:*`, on the device, or in the tab when the device is full). A file with an unsaved team on the device opens only in versions that keep them there. Other tabs' session storage cannot be read. Downloaded voice packs and media, browser permissions and analytics identifiers stay behind. Original single-game exports remain separate.

The checksum catches accidental damage. Open only trusted files. A valid checksum cannot prove provenance. Collection validators check row schemas, IDs and versions. Gameplay-specific nested payloads still belong to the game readers. A file with older schema versions is upgraded when it is opened, with the same `migrationStrategies` as the database, and then checked like any other. So those steps must work on a record alone, without the collection. A newer schema version, collection or setting is refused, with the advice to update. The fingerprint is of the file as it came, so that a file stays the same copy after a later upgrade. The check before removing an original compares the upgraded records. The limit is 128 MiB. `src/recover/olderFiles.integration.test.ts` opens every recorded old database as a file, and a real file from 3.4.0. Keep a file in a private location.

## Moving between addresses

Close other windows of the same game first. A user gesture opens only the matching production or staging Legends address. Both sides require the expected origin, window reference, protocol and message. No save data goes in a URL. If a popup, independent app container or blocked opener prevents handoff, download a file in the original installed app and open it in the destination. Inspect the summary and choose Use this copy. Open the new game in that same window to retain tab-only state. Verify the season and games before removing any old shortcut.

Recovery uses Web Locks to exclude open games during the copy. A browser without that API can still export a file. Rows are inserted into a separate database and read back after closing. The review step offers a file of the current progress first. The profile pointer changes only after verification. A journal restores settings on interruption. `src/recover/restoreSeason.integration.test.ts` stops a restore at both of these points, and plays a season to its end with and without a move in the middle. Reopening the same backup never overwrites subsequent progress. Earlier profiles remain on this device and use disk space. This is a one-time copy. Profiles do not synchronize. Older versions predating the lock must be closed manually.

## Deployment boundary

Keep the apex and www serving Legends. Keep staging.blipit.net working. Publishing this PR or a new selector preview does not authorize a domain cutover. Test old installed apps online and offline, file fallback, transfer and rollback on both staging origins first. The selector repo keeps future migration artifacts separate from Pages. Preserve the existing manifest identity and /recover/ on the old origin for late returners. The browser's optional installation update does not copy game data. No automatic data deletion or blanket storage reset belongs in the rollout.

## Checking the new copy and keeping the original

On blipit.net and staging.blipit.net, Home offers a one-time copy when this browser has saved games or a season. You can keep playing or postpone the reminder for 30 days. Each address can inspect only its own storage. No automatic redirect or transfer happens. A confirmed handoff suppresses the reminder until this profile has new game or season writes.

Keep both windows open. On the receiving site, check the season names, saved game and score after **Use this copy**. **Continue to Legends** keeps the original. To remove the old copy instead, choose **I checked my copy**, then return to the original window. **Remove original…** opens a separate confirmation with **Keep original** focused. Escape cancels. Check the separate acknowledgment to enable the final delete button. It resets every time you open the dialog. A .blipit backup is useful insurance before moving.

Removal applies only to the transferred active Legends profile and its portable preferences on this browser’s source origin. Earlier profiles, unrelated site data, installed apps and downloads stay. The feature needs both live documents, an uninterrupted private channel and exclusive access on each origin. It compares current records and preferences against the handoff again. Changes, unavailable locks, stale windows, reloads and file-only restores never authorize removal. If a tab holds a draft or other tab-only progress, continue in the receiving window and keep the original. A reminder timestamp is never a deletion credential.

The two browsers’ databases cannot participate in an atomic transaction. A device or browser failure during physical cleanup may leave a partially removed old profile. Check the verified destination before doing anything further. This flow never deletes the destination.

## Installed launch in 3.1

The separate, unpublished directory build sends old standalone icons to /recover/#installed on the original origin. Only an allowlisted source, installed display mode, that exact fragment and an online device qualify. A direct visit to /recover/ always stays in recovery. A clean profile with no game, settings, draft or history can open the destination. Otherwise the shortcut compares the current source profile, records and preferences against a locally stored fingerprint from a verified handoff under the origin lock. A stale marker from 2.2, new play, a profile switch, other profiles, tab-only data or a failed check keeps the recovery controls available. The comparison validates this device’s original. It cannot tell if the player later cleared the destination. No cross-origin data is read automatically and this check can never authorize deletion.

The original shortcut may open a separate browser window. Players should keep the old icon through verification, install Legends from its own address if needed, then launch that icon and check their saves again. Use the .blipit file inside the new standalone context if the browser and installed app have separate storage. The optional Chrome manifest change only moves installation metadata. Keep it disabled until the owner approves a tested cutover. Test real installed iPhone, Android and desktop devices, older offline versions, blocked popups and returning users first.
