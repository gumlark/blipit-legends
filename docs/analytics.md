# Usage reports

What the game tells PostHog. What 3D Broadcast reports is in [broadcast/analytics.md](broadcast/analytics.md). Every new feature adds its own reports here, see "New features come with reports" in [AGENTS.md](../AGENTS.md).

- Both `blipit.net` and `legends.blipit.net` report as production. Their staging sites, `staging.blipit.net` and `staging.legends.blipit.net`, report as staging. Previews, local builds, tests, robots and AI visits do not, see [below](#tests-and-ai-visits). Every event says which site it came from in `environment`: `production`, `staging` or `preview`, by the address of the page. Leave the last two out of every chart about players with "is not", because events from before 2026-12-23 have no `environment`. The [Legends analytics package](../packages/analytics/README.md) checks both sites. The game reaches it through `sendEvent` and `sendPageView` (`src/shared/utils/analytics.ts`).
- No person profiles. Nobody is recognized across visits without an OK (see "Players who said OK" below). Production keeps a random tab ID and visit facts in `sessionStorage` under `blipit:visit`. A reload or help page in that tab continues the visit for up to 24 hours. Recording requires a separate yes.
- Reports go to `https://e.gumlark.com`, the address all of the studio's sites share. The [studio policy](https://gumlark.com/privacy) lists Cloudflare as the intermediary. To change it, change `SERVER` in `public/visits.js`.
- Global Privacy Control or Do Not Track blocks both providers. `@blipit/analytics` checks the signals and connection again when a report leaves the idle queue. It drops blocked and offline events. `src/shared/utils/webAnalytics.ts` loads Vercel Analytics only on a Vercel build with an active reporter and page filter. A missing or blocked `visits.js` disables both providers.
- No player, team or save names, no seeds, nothing anybody typed. `sendEvent` drops any text with a space or a capital letter, but that is a second check: only pass fixed codes. Pages are reported by their route, `/teams/:teamId/edit`, without the id.
- `packages/analytics/src/routes.ts` maps both providers to a fixed list of router templates. Add new pages there and run `src/shared/utils/visits.test.ts` when routes change. The help site passes its published topic from Astro at build time. The transport skips unknown game routes.
- Reports never influence the game. Do not read anything back from them.

Every event also carries the release that sent it (`version`, the number in `package.json`, and `sha`, the short commit; the page hands both to `visits.js` on its script tag), whether it runs as an installed app (`installed`: `yes`, `no`), the page, the kind of device (phone, tablet, desktop), browser, system, and the source site if it matches the list in `packages/analytics/src/context.ts`. Other external sites appear as `other`. Reports omit query strings, campaign tags and fragments. Vercel Analytics, which counts page visits only, does report the country. PostHog gets no location: `$geoip_disable` is on, and the PostHog project must be set to drop IP addresses.

| Event               | When                                                                                               | Details                                                                                                                                                                                                                                                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `$pageview`         | A page of the game or the help opens                                                               | `came_from` (`outside`, `game`, `help`)                                                                                                                                                                                                                                                                                                                      |
| `engaged`           | Once per page load, at the player's first order or after half a minute of play                     | `engaged_by` (`command`, `play`)                                                                                                                                                                                                                                                                                                                             |
| `session_end`       | The page is hidden or closed after a game ran in front of the player                               | `seconds`, `final` (whether the page was closing)                                                                                                                                                                                                                                                                                                            |
| `page_left`         | The page is hidden or closed, on every page of the game and the help, also when no game ran        | `seconds` (how long the page could be seen since it loaded), `doing` (`none`: no game open, `opening`, `play`, `decision`, `break`: between half-innings, `over`, `practice`: batting practice, not paused), `picture` (the 3D picture: `none`, `loading`, `shown`, `failed`), `closing` (whether the page was closing)                                      |
| `link_clicked`      | A link to another site of the studio is followed                                                   | `link` (`gumlark`)                                                                                                                                                                                                                                                                                                                                           |
| `install_pressed`   | The Install button on the home screen is pressed                                                   | `way` (`prompt`: the browser's own window opens, `iphone`: the steps for Safari, `steps`: the steps for other browsers)                                                                                                                                                                                                                                      |
| `app_installed`     | The browser says that the app was installed, with the button or its own menu. iPhones never say it |                                                                                                                                                                                                                                                                                                                                                              |
| `game_started`      | A new exhibition or league game begins. Continuing a save is not a start                           | `manager` (`on`, `off`), `view` (`classic`, `broadcast`), `engine` (`new`, `classic`)                                                                                                                                                                                                                                                                        |
| `game_finished`     | The last out of a game played here, including one continued from a save                            | `manager`, `view`, `engine`, `continued` (`yes`, `no`)                                                                                                                                                                                                                                                                                                       |
| `game_stuck`        | A Classic game shows no new pitch for a minute though nobody paused it and no question waits       |                                                                                                                                                                                                                                                                                                                                                              |
| `manager_decisions` | Manager Mode asked questions since the last report                                                 | `shown`, `answered`, `passed`, `timed_out`                                                                                                                                                                                                                                                                                                                   |
| `league_started`    | A season begins                                                                                    | `teams`, `games`, `managed` (`yes`, `no`), `how` (`generated`, `picked`: with the player's own teams, `next`: a later season)                                                                                                                                                                                                                                |
| `league_finished`   | The last game of a season has been played                                                          | `teams`, `games`                                                                                                                                                                                                                                                                                                                                             |
| `league_abandoned`  | A season is given up                                                                               | `teams`, `games`, `played_percent`                                                                                                                                                                                                                                                                                                                           |
| `league_problem`    | Something is wrong with a season that is opened. Once per season and page load                     | `teams`, `games`, `status` (`active`, `complete`), `problem` (`no_games`: it has none, `stuck`: it goes on but no game of its day can be played, `unfinished`: it is over but games are left, `no_champion`: it is over and nobody won it, or not the winner of the final, `standings`: the records don't match the finished games), `settled` (`yes`, `no`) |
| `team_saved`        | A custom team is saved, or teams are imported (once per file)                                      | `how` (`new`, `edit`, `import`)                                                                                                                                                                                                                                                                                                                              |
| `team_continued`    | The team editor opens with changes that were not saved the last time                               | `how` (`new`, `edit`)                                                                                                                                                                                                                                                                                                                                        |
| `random_used`       | A random button in the team editor changes a player. Once per kind while the editor is open        | `what` (`face`, `hair`, `body`, `gear`, `ratings`, or `many`: looks for many players at once)                                                                                                                                                                                                                                                                |
| `player_chosen`     | Somebody goes to another player in batting practice or the team editor. Once per way and page      | `where` (`practice`, `editor`), `how` (`arrow`, `window`: from the list a phone opens, `list`: from the one beside the picture)                                                                                                                                                                                                                              |
| `save_failed`       | A save could not be opened, imported or exported                                                   | `action` (`open`, `import`, `export`), `reason` (`missing`, `newer`, `damaged`, `no_engine`, `missing_team`, `unreadable`, `other`)                                                                                                                                                                                                                          |
| `storage_full`      | The device has no space for something. Once per kind and page load                                 | `what` (`game`, `team`, `season`, `stats`, `voices`, `offline_3d`, `announcers`, `open` when the database could not even be opened, or `erased` when the browser then threw away everything that was saved), `used_mb` (what BlipIt itself takes up, rounded to 10; missing where the browser does not say)                                                  |
| `storage_freed`     | A player removes a download in the "Free up space" window                                          | `item` (`voices`, `offline_3d`, `announcers`)                                                                                                                                                                                                                                                                                                                |
| `practice_opened`   | Batting or pitching practice starts                                                                | `mode` (`batting`, `pitching`)                                                                                                                                                                                                                                                                                                                               |
| `practice_controls` | The first swing or pitch of a practice, and the first after another `swing` or `meters` was chosen | `mode`, `control` (`touch`, `mouse`, `keyboard`), `side` (`off`, `right`, `left`: where the main button is), `swing` (`flick`, `tap_up`, `tap_straight`, `tap_down`), `meters` (`on`, `off`: whether a swing shows when and where the bat met the ball)                                                                                                      |
| `practice_played`   | Practice was played since the last such report                                                     | `mode`, `pitches`, `swings`, `contacts`, `speed` (`slow`, `medium`, `fast`, `real`), `seconds`, `announcer` (batting only: `heard`, `failed`, `muted`, `quiet`; `captions`: `on`, `off`; `level_choice`, `pitch_choice`: `kept`, `changed`; `shortcuts`: `none`, `used`)                                                                                     |

- The game and help pages use `strict-origin` so request referrers omit paths and queries even for same-site analytics. The browser can no longer distinguish a link from another help page from a link from the game by its referrer alone. Both appear as `game` in `came_from` when the browser supplies only the origin.
- `came_from` says whether a page load is an arrival. The first page of a load goes by the site before it, and a page that is loaded again counts as a move inside the site. Pages opened later in the same load are always `game`.
- `seconds` is the time so far in this page load during which a game was running where the player could see it, in Classic or 3D. Paused, finished and hidden games don't count; a decision that waits for an answer does. The event is sent again each time the page is hidden, so use the highest number of a visit and never add them up. `final` says that the page was closing when this was sent. Many pages, most of all on phones, are hidden first and closed later without another report, so don't count closed pages with it.
- `page_left` is sent every time, because a phone may never give the page another chance. The newest one says how the visit ended, unless other events follow it: then somebody came back, or the game went on out of sight, on the radio or in the pop-out window. For those, read `session_end` and `game_finished` as well, because `seconds` counts only the page itself. `picture` is `failed` only while 3D is still open; after a switch to Classic it is `none`, and `broadcast_failed` has the reason. A paused game counts as `play`. Following a link to the help, or reloading, also ends a page. PostHog's own `$pageleave` pairs with the page views and says nothing about the game. How long 3D had been loading is in `broadcast_left_loading`.
- An order (`command`) is an answer to a manager's question or a substitution. Skipping a question is not one.
- A page that stays open for more than a day, or starts to be recorded, goes on as another visit, without a second `engaged`. The share of engaged visits is therefore a little low.

League games simulated without being opened are not counted as games.

- `engine` retains the existing values for compatibility with historical reports. Use `view` to compare Classic with 3D Broadcast. `continued` marks a game reopened from a save or after a reload. A game restarted before its first save counts as another start.
- `manager_decisions` counts the questions Manager Mode asked since the last such report, and is sent when a game ends or is left and when the page is hidden. Add the numbers up. A question can be shown in one report and answered in the next. One that is dropped, because Manager Mode was switched off, has no outcome, and a reload shows it once more.
- `games` is how many each team plays before any playoffs. A season that ends in another tab is reported there. Seasons finished or given up before this was added have no `league_started`.
- `league_problem` names the worst thing that is wrong. The app first finishes what it was closed on, so a season that is only behind doesn't count. When that fails, `settled` is `no`: leave those out, because the season may be fine. Only the season's own page and its schedule are looked at. `unfinished` can come from seasons that versions before the playoffs ended too early. The same broken season is reported again at every visit, so compare it with the visits that open a league page, and don't read it as a number of seasons.
- `practice_played` is sent when practice is left, when the page is hidden or closed and when the speed changes. It holds only what was added since the last one, so add the numbers up. Practice is never a `game_started`. `announcer` is about Walt's remarks: `heard` once one was played to its end, `failed` when one, or the list of them, could not be had in time, `muted` when the announcers or all sound were turned off, and `quiet` in every other case, for example when no recorded line was left or the browser held the sound back. The first of these that is true counts. With captions on, his words are still shown when he can't be heard; `captions` tells whether they were on, when the report was sent. `level_choice` and `pitch_choice` say whether the player chose another level or other pitches during the round, with a button, in the pause menu or with a key; a level that goes up by itself is `kept`. `shortcuts` is `used` once L or M was pressed.
- `team_continued` also comes after a reload with unsaved changes. Its chart, "Unsaved teams that were continued", compares `new` with `team_saved` of the same visit. How many people use the random buttons is in "Random buttons in the team editor", `random_used` by `what`.
- `save_failed` is about what the player tried to do. A game that is open in another tab is no failure. `open` includes the game that goes on by itself after a reload.
- `game_stuck` is sent once per place where a game stops, only while the page can be seen. 3D has `broadcast_stuck`.

## Tests and AI visits

The owner decided on 2026-12-22 that visits by tests and AI don't count. `packages/analytics/src/eligibility.ts` sorts every visit out before anything is sent, for PostHog and Vercel Analytics alike.

- An automated browser sends nothing on any site, nor does a robot. A preview or a local build sends nothing.
- `?count=off` on any page sends nothing from that browser tab until it is closed, on every page of that site. An AI or a tester who uses an ordinary browser opens the live and the staging site with it, in every new tab.
- `?count=test` does the opposite for that tab: it counts even an automated browser or a preview, with the true `environment` and with `is_test: true`. Test visits use temporary IDs and never read or change a recording choice. Use it only to check the counting itself, in as few visits as that takes. It respects browser privacy signals and the separate production opt-out. Leave `is_test` out of every chart about players. Vercel Analytics can't mark a test, so it never counts one.
- Both are kept in `sessionStorage`, so they never switch counting off for the person whose browser it is.

## Leave your own visits out

For future visits, choose **Settings → Don’t count me** in each browser profile on each device. That stops both providers, errors and recording across the BlipIt sports games. For a single test tab, open the game with `?count=off` from the start. Neither choice removes reports already delivered.

For earlier visits, or to keep testing with reports on, use the event’s `distinct_id`. If you already chose **OK**, look in your browser’s developer tools under **Application** or **Storage → Cookies** for the BlipIt site. Use only the value of `blipit_id` before opting out. Keep it private. Never paste cookies into an issue, shared dashboard, source file or chat. There is no need to enable recording to exclude future traffic.

In a [PostHog insight filter](https://posthog.com/docs/product-analytics/trends/filters), choose a SQL expression. Replace the examples inside PostHog only. In the return queries below, add the last condition with `AND` inside the innermost `WHERE`, before grouping.

```sql
properties.app = 'legends'
AND properties.environment = 'production'
AND coalesce(toString(properties.is_test), '') != 'true'
AND distinct_id NOT IN ('example-browser-a', 'example-browser-b')
```

- This filters matching events in that report only. Use `IN` instead for a private check of your own traffic. Check who can see the query before saving it. Vercel counts are separate.
- A shared browser includes everyone who uses that profile. Separate browsers, private windows and other devices can have different IDs. The cookie spans BlipIt subdomains. Clearing site data, expiry or withdrawing consent ends that continuity. Keep any known older IDs in the exclusion if needed.
- Before OK, the ID belongs to a visit. A fresh tab can have another one. If you first said OK partway through a visit, earlier events keep their original ID. To exclude the whole visit, also exclude its known `properties.tab` value, which stays the same through that first OK. Without a known ID you cannot reliably pick out older anonymous visits from the return flags.
- The [privacy policy](https://gumlark.com/privacy) describes a random browser ID after OK. Legends has no signed-in account to identify. Core uses memory and `person_profiles: "never"`. Keep `$process_person_profile` false. Avoid `identify`, aliases, groups, person property calls and `$set` or `$set_once` updates. [PostHog can group events without a person profile](https://posthog.com/docs/data/anonymous-vs-identified-events).

### Moving a game

A `.blipit` backup carries game data and [selected preferences](../src/storage/progressProfile.ts). The receiving browser keeps its own counting choice, recording consent and IDs. Never link browsers by a file, save or backup fingerprint. The intro preference can make a restored game look like a return, even on a new device. A return flag alone cannot identify the browser that made the backup.

## Browser profile release checklist

The [chooser change](https://github.com/gumlark/blipit.net/pull/6) reads the same domain cookies on the production home page. An existing valid OK covers the original Legends purpose only. Do not silently extend it to the chooser. Only a new OK after the revised details are shown writes the chooser scope marker. No thanks and full opt-out remove it. No IDs in saves, handoffs, URLs or logs.

The [published notice](https://gumlark.com/privacy) currently limits counting to Legends. Update that sentence and the details available before OK before enabling the chooser. [CNIL FAQ 27 and 35](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ) discuss one site across technical subdomains and layered explanations. [ICO storage limitation](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-protection-principles/a-guide-to-the-data-protection-principles/storage-limitation/) calls for a justified period or criteria. The numbers below are design proposals. Review audience safeguards, withdrawal and prompt erasure separately from routine expiry. Keep rollout absent until these are reviewed and operational. In launched mode a missing, future or 48-hour-old cleanup timestamp blocks browser-linked dispatch even on reload. Never restore legacy mode after launch.

**Disabled.** Core 0.12.0 supports browser profiles. The Legends release gate in `packages/analytics/src/profiles.ts` keeps them off. The draft changes neither the banner nor what the live game sends.

The proposed profile groups one consenting browser's events in PostHog People. A browser can be shared. Use a private internal traffic filter on a known profile, without adding names, emails, save identifiers or device fingerprints. This is not a count of human players.

- Core 0.12.0 is pinned. Run the intercepted SDK tests before launch. Keep profiles off for staging, tests, missing cookies, No thanks, opt-out, DNT and GPC. Only the current shared OK and matching browser ID qualify. Do not infer permission from a running recorder.
- A valid existing OK qualifies on the next permitted report, including in Help. [PostHog can link retained events and recordings with that same ID](https://posthog.com/docs/privacy/data-storage). Do not backfill, alias tab IDs or restore IDs from a file. Earlier recordings still expire at 30 days. A fresh OK starts a separate visit for profiles. No thanks and full opt-out remove the cookie and end the link.
- Review the [studio policy source](https://github.com/gumlark/gumlark.com/blob/HEAD/docs/privacy.html), the Help privacy section and Settings together before release. Proposed wording for the BlipIt section follows.

> When you choose OK, PostHog groups visits, errors and available recordings under one random browser ID. This includes earlier reports with the same ID if your OK still applies. Anyone sharing this browser may appear together. We use these groups to understand repeat play, investigate problems and leave our own tests out. We don’t attach your name, email or saves. No thanks or Don’t count me stops adding to the profile and removes the ID from your browser. We request profile deletion when your one-year OK ends, or sooner if you withdraw or ask. Recordings expire after 30 days. Counts and error reports can remain for up to seven years.

- **Proposed policy in [studio draft #47](https://github.com/gumlark/gumlark.com/pull/47).** Match the original OK expiry. The 13-month local return note is unrelated. [Event retention does not expire profiles](https://posthog.com/docs/privacy/data-storage#data-retention). Before rollout verify a private daily cleanup job using the [People API](https://posthog.com/docs/data/persons#deleting-person-data). Keep credentials off clients. Scope candidates to a verified project and BlipIt-only profiles, using a trusted record of the original OK expiry and a single unmerged ID. Reject ambiguous ownership and alert for manual review. Never delete a mixed profile automatically. Verify profile-only deletion separately from requests covering associated events or recordings.
- Expire the profile at the start of the original UTC choice day plus 365 days. An ID can be replaced mid-grant. Never derive the deadline from its UUID, a new visit or the first profile event. Process earlier withdrawal and verified requests promptly. A separate private owner must establish the consent expiry record and verify withdrawal delivery before enabling. Test pagination, dry-run counts, failed and delayed responses, repeat runs, deletion confirmation and outage alerts on synthetic data. Never log identifiers. Keep the job running after a rollback. Require a short-lived readiness signal from that job, verified on each delivery. Block the launch until expiry or loss of that signal also blocks linked IDs across reloads and old clients. Turning off processing alone cannot detach an ID already linked in PostHog.

## Reading the numbers

- A finish means the game ran to its end. Games play themselves, also in a hidden tab, so it does not show that somebody watched. `engaged` and `session_end` do.
- Finishes divided by starts is a trend, not an exact rate. A game continued from a save can finish days after it started, and a league game left halfway starts over, which counts as another start.
- `manager` and `view` are the settings at that moment, and people can switch both during a game. Do not split the finish rate by them.
- A game replayed from an older save counts as finished again. Offline play and blocked trackers are missing.
- Read the [return visit report](#return-visits) for repeat play. PostHog’s built-in retention, lifecycle and unique user counts follow `distinct_id`: the tab ID without an OK, so they miss returns in fresh tabs, and the browser cookie ID after one. These counts cannot tell how many people played.
- `storage_full` misses devices that were also offline, and files that the service worker keeps in the background. How much space a device has left is not in it: browsers do not tell.
- `/stats` counts twice when it moves on to a team's stats. What is reported while a page closes, such as `broadcast_closed`, can carry the next page.

## Return visits

The same fields as Verticopolis Web apply to production visits with available storage. The game and help pages use `$pageview` as their common event. A visit is one tab (`tab`), even if the recorder changes `$session_id`. A visit to help counts too. To measure gameplay alone choose a gameplay event instead.

- `returning` is true if this origin has a prior visit note or the studio intro was already marked seen when the page opened. The first visit keeps its original value through reloads. This measures returning visits to the site. It does not establish whether a player completed a game.
- `first_week` is the first Monday in UTC for that device’s first observed week, or `earlier` when the intro was already seen. `new_day` and `new_week` mark the first visit of a UTC day and Monday-based week. Count each tab once. The flags repeat on its events.
- `blipit:visitDates` holds the first week, last day and creation day in local storage. It expires after 13 months without renewal. Staging, tests and previews never read or update it. A full opt-out, Global Privacy Control or Do Not Track removes it on a normal production load.
- These are estimates. Separate origins, simultaneous tabs, duplicated tabs, cleared storage and browser session restore affect counts. Production addresses keep separate notes. The report omits visits missing the new fields. Older visits cannot be backfilled.

Run this read-only query in the BlipIt SQL editor. Weeks start on Monday in UTC to match the device counter, independent of the project's New York time zone. The current week is partial.

```sql
SELECT week, count() AS visits, countIf(played_before) AS returning_visits,
       round(100 * countIf(played_before) / count(), 1) AS returning_percent,
       countIf(week_start) AS active_devices,
       countIf(week_start AND first_week != toString(week)) AS returning_devices
FROM (
  SELECT coalesce(toString(properties.tab), distinct_id) AS tab, toStartOfWeek(toDate(min(timestamp), 'UTC'), 1) AS week,
         argMin(properties.returning = true, timestamp) AS played_before,
         argMin(properties.new_week = true, timestamp) AS week_start,
         argMin(toString(properties.first_week), timestamp) AS first_week
  FROM events
  WHERE event = '$pageview' AND properties.app = 'legends'
    AND properties.environment = 'production'
    AND coalesce(toString(properties.is_test), '') != 'true'
    AND properties.returning IS NOT NULL AND properties.first_week IS NOT NULL
    AND properties.new_week IS NOT NULL
    AND timestamp >= toDateTime(toStartOfWeek(toDate(now(), 'UTC') - INTERVAL 7 WEEK, 1), 'UTC')
    AND timestamp <= now()
  GROUP BY tab
)
GROUP BY week ORDER BY week LIMIT 8
```

## First-week return curve

A browser with an OK keeps one `distinct_id`, so both queries group by the `tab` property. Events sent before it was added have the tab ID as their `distinct_id`.

Group the first visit of each device this week by the week it first visited. Week zero gives the starting number of devices. Later rows show the percentage seen again. This estimate excludes earlier devices with no known first week. A missing later row may reflect an incomplete week or no observed returns.

```sql
SELECT first_week, weeks_later, devices,
       round(100 * devices / nullIf(max(if(weeks_later = 0, devices, 0))
         OVER (PARTITION BY first_week), 0), 1) AS retained_percent
FROM (
  SELECT first_week, dateDiff('week', toDateOrNull(first_week), week) AS weeks_later,
         count() AS devices
  FROM (
    SELECT coalesce(toString(properties.tab), distinct_id) AS tab, toStartOfWeek(toDate(min(timestamp), 'UTC'), 1) AS week,
           argMin(properties.new_week = true, timestamp) AS week_start,
           argMin(toString(properties.first_week), timestamp) AS first_week
    FROM events
    WHERE event = '$pageview' AND properties.app = 'legends'
      AND properties.environment = 'production'
      AND coalesce(toString(properties.is_test), '') != 'true'
      AND properties.returning IS NOT NULL AND properties.first_week IS NOT NULL
      AND properties.new_week IS NOT NULL
      AND timestamp >= toDateTime(toStartOfWeek(toDate(now(), 'UTC') - INTERVAL 7 WEEK, 1), 'UTC')
      AND timestamp <= now()
    GROUP BY tab
)
  WHERE week_start AND toDateOrNull(first_week) IS NOT NULL
    AND toDateOrNull(first_week) >= toStartOfWeek(toDate(now(), 'UTC') - INTERVAL 7 WEEK, 1)
  GROUP BY first_week, weeks_later
)
ORDER BY first_week, weeks_later LIMIT 64
```

## Errors

`src/shared/utils/reportErrors.ts` tells PostHog's error tracking about errors that nothing in the game catches, those behind the "something went wrong" page, and those the game logs with `appLog.error` before it goes on. They are sent like the events above: nothing for a browser that asks not to be tracked.

- An error is sent as its type, the place in our code and a short fixed text: the beginning of a message that browsers write themselves, or an error code, with the part of the database it is about (such as `DB6 batterGameStats`). Anything else can hold a name or a whole save, so it is left out; the place in the code tells those errors apart.
- Only JavaScript files in the published game and help asset folders qualify as stack frames. Reports strip script URL queries and fragments, and use a fixed set of error types.
- Errors from browser extensions are not sent. Errors on the help pages are sent too, with the address of the page. Errors inside workers are not covered yet. A page load sends each error once, and ten at most.
- The help pages have no source maps, so a place in their code stays hard to read.
- A write that fails because the device is full is not sent as an error, because `storage_full` counts it.
- PostHog reads the source maps from the live site, so no upload key is needed. They are public, like the code. After a new release the maps of the old one are gone, so an error first seen from an old copy of the game stays unreadable.
- The first 100,000 errors a month are free, shared by all of the studio's projects.

### The crash report

The "something went wrong" page (`CrashScreen`) also offers a report to copy, written by `src/shared/utils/crashReport.ts`: version and build, time, page, error, browser, screen, whether the browser translated the page, the last steps before the crash (such as going to the background) and the places in the code. It uses the same safe words for errors, so it holds no team or player names and nothing from saves. The game never sends it: the player does. The last one stays in `localStorage` (`lastCrash`) for 30 days, and the Contact page offers it after a reload.

## Recordings

The home screen offers recording separately from anonymous counting. One choice covers every BlipIt sports game on blipit.net and its subdomains.

- **No thanks** keeps anonymous counting and stops replay. **OK** also loads the masked recorder. An OK or a No thanks lasts a year from the day it was given. An earlier No thanks keeps its own day and loses any old device ID. An earlier OK, from before the question mentioned the ID, is asked again. Closing the question the first time counts as **No thanks**; when changing an answer it changes nothing.
- **Don’t count me** stops both providers and recording. A separate flag in local storage (`blipit:countingOff`) survives the recording choice’s expiry and older builds clearing that choice. It applies to every BlipIt sports game, through the shared cookie, until the player changes it or clears cookies and storage. Players change the choice in Settings (`RecordingSetting`). Open tabs follow changes. If storage is unavailable the choice may last only for this page.
- `QUESTION_IS_ON` in `src/features/recording/switch.ts` controls the question and recording. The SDK uses memory only.
- `masking.ts` hides all text but numbers (scores, counts, averages; no more than three digits in one piece of text), all fields and every attribute that isn't needed to draw the page. Words that are always the same can be shown with `SHOWN_IN_RECORDINGS`; never use it where a name can appear. The 3D picture is not recorded.

### Players who said OK

After an OK on blipit.net or a subdomain, events and recordings go out under one random browser ID (`packages/analytics/src/choice.ts`), so the same browser can be followed from visit to visit and from one BlipIt sports game to another. Two cookies, readable only by blipit.net and its subdomains, hold it:

| Cookie          | Holds                         | Lasts                                                             |
| --------------- | ----------------------------- | ----------------------------------------------------------------- |
| `blipit_player` | the answer and its day        | a year from the answer; "Don't count me" for as long as visits go |
| `blipit_id`     | the browser ID, only after OK | half a year from the last visit, never past the OK                |

- No thanks and "Don't count me" delete the ID at once, in every game. Saying OK again starts a new one.
- One answer covers every game. A game's own older No thanks or "Don't count me" is taken in once, and the more private answer wins.
- Staging, previews and test visits have no ID.
- The tab's saved visit (`blipit:visit`) keeps only the last four characters of the ID, enough to see that it changed. It is restored only under the ID it was saved with, or again without one, so a reload never joins what comes before a No thanks or a new OK to what follows.
- An OK after a No thanks starts a new visit, so the return reports count it as a second, returning one, also for somebody new that day.
- The question shows its words and three links: the policy, "What we count anyway" (opens the details under the words) and "Don't count me".
- Another BlipIt game joins by using the same question wording and this code.
- Safari may drop a cookie set by a script after seven days without a visit. Such a player is asked again and gets a new ID. Not yet tried on a real device.
- A recording that runs past 24 hours in one open tab stays under the player ID.

Staging never asks and never records. PostHog records only while session replay is on in its project settings. The free recordings are shared by all of the studio's projects, so keep a spending limit on them. Children: the UK's Children's Code covers online games that children are likely to use and wants the private choice as the default, which it is here; the US children's law (COPPA) covers sites aimed at children, or that know a user is under 13, which as we read it is not this one. So the question tells anyone under 16 to say no. The question's words are short, the owner's choice of 2026-12-30, agreed with the studio; what is counted anyway opens under them. It links to the studio's policy at gumlark.com/privacy: keep the two in step. This was read on 2026-12-22 and is not legal advice.

Recording more, or showing more of the screen, needs the owner's yes and a change to the Privacy section of `help-site/src/content/docs/saves.mdx`.

New events and details show up in PostHog by themselves. When adding one, list it here and check that the Privacy section of `help-site/src/content/docs/saves.mdx` still covers it.

Google Analytics was used until December 2026. Its old numbers are still there; the two count differently, so do not compare across the switch. `packages/analytics/src/eligibility.ts` removes the cookies it left.

## PostHog SDK migration

[Story 22.24](../_bmad-output/planning-artifacts/epics.md#story-2224-send-legends-events-through-the-official-posthog-sdk) is P1. The release checks below remain open until verified on both production and staging hosts.

### How delivery works

The game and help site use the optional [Core browser entry](https://github.com/gumlark/blipit-core/blob/v0.12.0/docs/analytics.md) for one memory-only `posthog-js` client. The public script blocks reporting by default and supplies project and page metadata. The private `@blipit/analytics` workspace checks eligibility and prepares anonymous tab and date fields. It queues up to 100 events while the SDK loads. It has no network fallback. A blocked SDK can cost a visit, including a quick exit before load.

The router and static help topics supply public route templates. Each accepted `$pageview` gets one `$pageleave` on route change or page hide. A restored page gets a fresh view. Exits retain the SDK pageview reference, duration and available scroll percentages. The filter replaces the previous path with the matching template. Document-level `$web_vitals` reports keep numeric FCP, LCP, CLS and INP values against the initial view and can name a known component. Browser support and interactions determine which measurements are available.

Recording uses this same client. Only a production player who agrees can load the recorder. The SDK adds its own proxy metadata. Tests use synthetic data and intercept delivery before checking the decoded events.

### Why automatic capture is limited

Legends sends settled routes and sanitized errors through the SDK. Automatic history and exception capture could duplicate those reports and include a raw team path or error message. General autocapture, heatmaps, network timing and dead swipes stay off.

### Finding unresponsive controls and slow components

Group `$dead_click` by `control` and the route. The SDK looks for a click with no visible response. The game only names the fixed buttons and links in [the client policy](../src/features/recording/client.ts). A click on an icon can count for its parent button. Unknown controls are dropped. Audio-only feedback and animation can look unresponsive to the detector, so check the control before assuming it is broken.

Break down `$web_vitals` by `inp_component` for a delayed interaction, `lcp_component` for a slow paint or `cls_component` for a layout shift. These optional labels name only approved regions of the home, team management, exhibition and game screens. A missing or unknown target still contributes its numeric measurement. Help pages retain numeric performance measurements. No raw selector, resource URL, text, click coordinates, element chain or team identifier is sent in these diagnostics. The same counting choice applies independently of replay consent.

The tested SDK version is pinned. Automatic retries could resend an earlier visit after a player opts out. Core uses one attempt per request, so a temporary failure can lose a measurement. Recheck both a failed request and a late failure after opting out before upgrading.

### Baseline on 3.2.0

[PR #629](https://github.com/gumlark/blipit-legends/pull/629) separated repeat visits from recording. [Release #640](https://github.com/gumlark/blipit-legends/pull/640) shipped that change. On 2026-12-29 both production hosts served the same `visits.js`. It sends ordinary events by beacon to `https://e.gumlark.com/i/v0/e/`. Only the recorder uses `posthog-js`, and its filter accepts snapshots alone.

[PostHog health](https://us.posthog.com/project/838286/web/health) flagged missing `$pageleave`, missing `$web_vitals` and an undetected proxy. The managed proxy was valid and served the project configuration. The custom sender omitted the SDK proxy marker. These checks do not establish where a live browser sent an event. The first production check had no eligible 3.2.0 pageviews yet.

### Verification checklist

1. **Delivery.** Use the [official SDK](https://posthog.com/docs/libraries/js) with `api_host` set to `https://e.gumlark.com`. In an isolated browser inspect requests from the deployed game and help pages. Record release, site, event type, method, destination host, path and response status only. Check redirects, SDK retries, replay traffic and duplicate senders. Block test delivery before it can affect production counts. Distinguish an intercepted request from a confirmed delivery. Never retain payloads, identifiers, cookies or recordings.
2. **Privacy.** Keep route templates, the event allowlist, IP anonymization and tab-scoped identity. Strip raw URLs, search strings, names, DOM text, console logs and network bodies. Disable replay until explicit consent and stop it on withdrawal. Recheck opt-out, Global Privacy Control, Do Not Track and connectivity before sending. Confirm no persistent tracking ID joins tabs or domains. Inspect storage and outbound metadata with synthetic fixtures.
3. **Navigation and performance.** Check exactly one pageview per accepted route and one corresponding exit on navigation or unload. Test repeated visibility changes, back-forward cache and quick exits. Verify available LCP, CLS and INP measurements without element attribution or sensitive URLs. Check UUIDv7 session IDs and the SDK’s actual proxy metadata. Recheck the three recommendations after normal traffic arrives.
4. **Reporting.** In project 838286, filter by `app = legends`, release, exact host and environment. Exclude tests and internal traffic. On `legends.blipit.net` and `blipit.net`, compare the [return visit report](#return-visits) with deduplicated eligible pageviews per host and tab. Check both first and returning visits, plus missing or inconsistent flags. A same-day return can qualify. Report missing traffic as unverified. On `staging.legends.blipit.net` and `staging.blipit.net`, confirm staging labels, no replay and no saved return facts. Keep staging out of production reports.

## Shared game events

[Core’s typed event hook](https://github.com/gumlark/blipit-core/blob/v0.12.0/docs/analytics.md) validates game starts and finishes, league starts and finishes, saved teams and studio links before they enter the idle queue. Legends retains a single route counter and its sport-specific events. The existing sender rechecks the policy when draining the queue. No provider has been added and no new host can count ordinary visits.

## Offline game events (disabled)

The game can pass a shared event directly to Core 0.13.0 when offline. Online events continue through the idle reporter. An event already waiting for idle delivery can still be dropped if connectivity changes. Pageviews, recordings and game-specific free-form events never enter the offline queue.

Only a separately approved offline choice may set offline=1 in the shared answer. There is no writer for that marker and the rollout is off. An existing OK alone gives no offline permission. Keep Help, tests, robots, staging, opted-out browsers and privacy signals excluded. Core rechecks the browser ID and original answer deadline. A changed or withdrawn choice purges pending data at the next check on each origin. Clearing site storage also removes that origin’s queue.

Allow at most 100 events, 32 KiB and one day per origin. Acknowledgements can be lost. Core preserves the event ID and occurrence time on retries. No guarantee of delivery. Before activation review the notice, permission controls, purge on rollback, service worker caching and real game UI tests separately from profile rollout.
