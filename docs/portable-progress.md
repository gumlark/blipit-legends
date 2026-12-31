# Portable Legends progress

Use Settings outside a live game, then Back up or restore progress. The recovery page is a separate HTML entry at /recover/. It starts no game, seeds no teams, offers no new service worker and contains no analytics or recording. It has its own precached document for existing offline installations.

## File format and address rollout

Legends writes and accepts binary .blipit files through @gumlark/blipit-saves. The stamp is legends, progress, schema 1. Only the window-to-window handoff uses the separate string protocol. The same record and preference validation, duplicate detection and verified-copy requirements apply to both paths. Team and single-game tools cannot replace a whole profile.

Keep the current production and staging addresses available. Rehearse opt-in transfer between staging origins first. Test browser, installed app, offline launch, interrupted copy and return to the original device. Do not redirect a player away from the only origin that can read their records. An address change requires matched recovery builds, explicit confirmation, a verified destination and separate owner approval. Leave the original recovery page reachable.

## What travels

The versioned Legends envelope carries all 13 app collections, their schema versions and selected game preferences. This includes the active engine's games and events, rosters, seasons, career records, broadcast preferences, the current tab's pending games, and unsaved teams (`teamDraft:*`, on the device, or in the tab when the device is full). A file with an unsaved team on the device opens only in versions that keep them there. Other tabs' session storage cannot be read. Downloaded voice packs and media, browser permissions and analytics identifiers stay behind. Original single-game exports remain separate.

The checksum catches accidental damage. Open only trusted files. A valid checksum cannot prove provenance. Collection validators check row schemas, IDs and versions. Gameplay-specific nested payloads still belong to the game readers. A file with older schema versions is upgraded when it is opened, with the same `migrationStrategies` as the database, and then checked like any other. So those steps must work on a record alone, without the collection. A newer schema version, collection or setting is refused, with the advice to update. The fingerprint is of the file as it came, so that a file stays the same copy after a later upgrade. The check before removing an original compares the upgraded records. The limit is 128 MiB. `src/recover/olderFiles.test.ts` opens every recorded old database as a file, and a real file from 3.4.0. Keep a file in a private location.

## Moving between addresses

Close other windows of the same game first. A user gesture opens only the matching production or staging Legends address. Both sides require the expected origin, window reference, protocol and message. No save data goes in a URL. If a popup, independent app container or blocked opener prevents handoff, download a file in the original installed app and open it in the destination. Inspect the summary and choose Use this copy. Open the new game in that same window to retain tab-only state. Verify the season and games before removing any old shortcut.

Recovery uses Web Locks to exclude open games during the copy. A browser without that API can still export a file. Rows are inserted into a separate database and read back after closing. The review step offers a file of the current progress first. The profile pointer changes only after verification. A journal restores settings on interruption. `src/recover/restoreSeason.test.ts` stops a restore at both of these points, and plays a season to its end with and without a move in the middle. Reopening the same backup never overwrites subsequent progress. Earlier profiles remain on this device and use disk space. This is a one-time copy. Profiles do not synchronize. Older versions predating the lock must be closed manually.

## Deployment boundary

Keep the apex and www serving Legends. Keep staging.blipit.net working. Publishing this PR or a new selector preview does not authorize a domain cutover. Test old installed apps online and offline, file fallback, transfer and rollback on both staging origins first. The selector repo keeps future migration artifacts separate from Pages. Preserve the existing manifest identity and /recover/ on the old origin for late returners. The browser's optional installation update does not copy game data. No automatic data deletion or blanket storage reset belongs in the rollout.

## Checking the new copy and keeping the original

On blipit.net and staging.blipit.net, Home offers a one-time copy when this browser has saved games or a season. You can keep playing or postpone the reminder for 30 days. Each address can inspect only its own storage. A confirmed handoff suppresses the reminder until this profile has new game or season writes.

On the receiving site, check the season names, saved game and score, then choose **Use this copy**. The original always stays: neither address offers to delete it, and nothing here deletes a game that was in use. One exception is outside the page’s control: on a disk with nothing left, Chromium can erase the storage of both addresses. A copy over 4 MB is therefore saved as a file before it can be used. Ways to remove an original existed until 3.14.2 and are in the history (`src/recover/recheck.ts`).

When there is already a game on the receiving address, the review shows it beside the copy, with when each was last played. Nothing is merged. What was there stays under **Earlier progress**.

## Without a second window

Home on legends.blipit.net and staging.legends.blipit.net asks the old address once whether something was played there, two seconds after the page opened. It opens the old address's `/recover/` in a hidden frame (`src/shared/utils/oldAddress.ts`), which answers from `src/recover/asked.ts`. In a frame that page shows nothing and answers its own new address only. Both addresses belong to the same site, so Chrome gives the frame the same storage as a tab there. Firefox and Safari still have to be tried on real devices.

- The question reads only whether there is a game or a season (`src/recover/hasPlayed.ts`), without opening the database.
- With nothing played on the new address, the first such answer opens `/recover/#first-visit` instead. That page copies without a button, only when the address holds nothing at all (`isEmpty`: no records and no earlier copy) and the copy is under 4 MB. Otherwise it shows the review as below. It tries once ever (`mayCopyByItself`), so a failed copy never keeps sending the player back.
- **Bring my games here** then opens `/recover/#bring`, which fetches a copy and goes through the same review, check and restore as every other copy.
- After "nothing there" it asks again in 7 days, after no answer in 1 day, after **Remind me in 30 days** then, and never again once a copy is in use. A version of the game from before this answers nothing: blipit.net has to be opened once, so that it updates.
- An installed iPhone app keeps its storage to itself, so there the frame finds nothing and a file is the way.

After a copy, the page tells players who installed BlipIt from the old address how to replace that app.

## The front page of blipit.net

On `blipit.net` and `staging.blipit.net`, `/` is the sports picker in `public/chooser/`. Every other address there stays the game, so `/recover/`, old links and `sw.js` keep working. Two places choose it and must agree (`src/shared/utils/homePage.ts`): `middleware.ts` on the server, and `src/sw.ts` for visitors who already have the service worker, offline included. An installed app that opens `/` goes on to `/recover/#installed` (`public/landing.js`), which offers **Keep playing here for now**.

`public/chooser/` and `public/landing.js` are generated by the `gumlark/blipit.net` repository. Don't edit them here. To update them, run `npm run prepare:cutover` there, then copy `cutover/apex/chooser/` and `cutover/apex/index.html` to `public/chooser/`, and `cutover/apex/landing.js` to `public/`.

## What isn't a game: counting

The copy holds games and settings, never what is counted about a player. The old address sends that separately (`readCarried`, `takeCarried` in `packages/analytics`), in the hidden frame and to the window that **Copy to** opens:

- **"Don't count me"** and a **"No thanks"** to recording. An opt-out also forgets the dates noted on the new address.
- **The dates of past visits**, so a returning player isn't counted as new. The older history wins.
- A **yes to recording** stays behind, so the new address asks again.

**Nothing is counted on the new address before the old one has answered.** Until then, on every counting page, events only queue: no PostHog client, no recording, no recording question (`beforeCounting`, `report.held`). An opt-out drops the queue. Until the old address has said what it has noted, even "nothing", nothing is sent on that visit and the next one asks again. So blipit.net must run a version that says it before the move goes live. What arrives is taken over once, so a choice made on the new address afterwards stands. A backup file doesn't carry any of it.

## When a copy is cut off

- **Too little room.** `src/recover/room.ts` compares the size of the copy with what the browser allows this site, before anything is written. Browsers don't say how much the device itself has left, so a write can still fail. Then the half copy is deleted, also when it stopped while still opening, and the old game stays in use.
- **The app is closed while it copies.** The name of the new database is noted before the first write (`blipit:unfinished-copy`). The next visit to the page deletes that one database, unless it came into use. It never goes by what looks unused: were the list of games lost, a player's only game would look unused too.
- **The answer gets lost.** If the new address has the copy in use but the old one never heard, sending it again confirms it, and what was played since stays.

## Installed launch in 3.1

The separate, unpublished directory build sends old standalone icons to /recover/#installed on the original origin. Only an allowlisted source, installed display mode, that exact fragment and an online device qualify. A direct visit to /recover/ always stays in recovery. A clean profile with no game, settings, draft or history can open the destination. Otherwise the shortcut compares the current source profile, records and preferences against a locally stored fingerprint from a verified handoff under the origin lock. A stale marker from 2.2, new play, a profile switch, other profiles, tab-only data or a failed check keeps the recovery controls available. The comparison validates this device’s original. It cannot tell if the player later cleared the destination. No cross-origin data is read automatically and this check can never authorize deletion.

The original shortcut may open a separate browser window. Players should keep the old icon through verification, install Legends from its own address if needed, then launch that icon and check their saves again. Use the .blipit file inside the new standalone context if the browser and installed app have separate storage. The optional Chrome manifest change only moves installation metadata. Keep it disabled until the owner approves a tested cutover. Test real installed iPhone, Android and desktop devices, older offline versions, blocked popups and returning users first.

## Safari keeps the two apart

In Safari's engine a frame of the old address sees its settings but none of its databases, so it
can't copy anything. It then answers `apart`, and Home on the new address sends the player to the old
address's `/recover/`, where "Copy to" does the move in a second window. The end-to-end tests assert
this for `webkit`.
