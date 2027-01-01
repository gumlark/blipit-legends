# 15.13 · WebGPU implementation and evidence

[Plan and trial decision](../planning-artifacts/epics.md#story-1513-compare-webgpu-renderers-with-todays) · [Mobile protocol](../planning-artifacts/mobile-performance.md) · [PR #1004](https://github.com/gumlark/blipit-legends/pull/1004)

**Decision.** Keep WebGL 2 as default. Offer WebGPU in every build on any device capable of running the game’s WebGPU scene. At the owner’s request the build flag was removed. Selecting WebGPU remains optional. The owner expanded eligibility to phones and tablets on January 1. The full-game and blind visual gates are still open.

## What the device must do

- In a secure context, an exposed adapter request lets the player try. Android support rolled out in stages. Safari 26 includes iOS and iPadOS. An input device tells us nothing about shader support. See [Chrome’s rollout](https://developer.chrome.com/blog/new-in-webgpu-121), [Chrome compatibility mode](https://developer.chrome.com/blog/new-in-webgpu-146) and [WebKit’s release notes](https://webkit.org/blog/17333/).
- Three 0.188 requests the adapter itself, including its compatibility path. Verify its backend, device and canvas before accepting it. Check the validation scope, draw counts and queue twice, once for rehearsal and again on the first live submission. Observe the picture separately. A fulfilled queue does not prove what reached the screen. See [WebGPU limits](https://www.w3.org/TR/webgpu/#limits) and [queue completion](https://www.w3.org/TR/webgpu/#dom-gpuqueue-onsubmittedworkdone).
- A phone may kill a page before it can report device loss. The in-game switch lasts only until reload. Keep the existing picture watchdog and crash protection. Avoid teaching WebGL automatic quality from trial pacing. On rejection, loss or a timed-out start, restore the host, allocate a fresh GL surface and continue the same game. Seat and Eyes retain the GL stadium feed.
- The owner’s Pixel 11 Pro diagnostic supports trying the renderer. A device-specific result requires the actual game. Start cold on Low at 100%, note the active renderer and native buffer, play two innings unplugged and compare against GL at the same brightness, refresh, weather and power settings. Alternate three cooled pairs. Check rotation, background return, saves, offline restart and installation separately. Record long frames, input latency, memory, power and temperature where available. Stop on warning, reload or loss. [Playwright emulation](https://playwright.dev/docs/emulation) exercises layout and input only.

## What ran

Isolated Windows Chromium for Testing (Playwright browser build 1228), NVIDIA Ampere, non-fallback device. The local trial was based on master 9ecbe7d1e, with selected renderer ideas by Naftali from 591228966. No device flags or user profile changes. All browser checks used one worker. A deliberately destroyed GPUDevice exercised the loss path. This is distinct from a driver reset.

- Lakewood at Riverside, seed text 37, paused center-field camera, separate day and night games. Ultra, native buffers 1911 × 1048, CSS 1274 × 699. A WebGPU frame and a fresh GL frame after loss shared the play, pause state and score. Screenshots include the surrounding stage and round to 1914 × 1049. No rescaling to claim 1080p. A/B detail crops show turf, jerseys, hair and shadows. A small camera shift, motion in the stands and overlay changes can also affect differences.
- The first Low pass exposed missing shadows and coaches’ boxes. A close view exposed white hair. Corrected the shadow setup, field markings, dirt and hair, then recaptured Ultra. WebGPU still uses simpler turf, fine shadows, sky updates, distant spectators and beard motion. Asset inputs are shared. Visual workloads differ.
- Exhibition pause and resume, manual replay on WebGPU and batting practice input and loss recovery passed. Default GL, missing adapter API, rejected adapter and a touch seat change passed. Offline first WebGPU TV after a GL download passed. Device and hook tests cover validation, timeout, late resolution, duplicate loss and fresh surfaces.

### Device and offline amendment

Chromium touch emulation used the desktop NVIDIA device. Both 390 × 844 and 1024 × 768 at DPR 2 started on GL, selected Try WebGPU through Picture quality, verified the live backend, rotated, and switched back. Low drew 585 × 732 then 1266 × 549 on the phone layout and 1387 × 780 then 1152 × 921 on the tablet layout. The panel closes when the picture restarts. Reopen it for the active backend. A fifth-inning save loaded in WebGPU with the network disconnected, then switched to Radio after the play. No physical mobile hardware or thermal results.

| Build    | Total JS, raw / gzip bytes | Optional TV download bytes |    Service worker precache |
| -------- | -------------------------: | -------------------------: | -------------------------: |
| Ordinary |     13,229,568 / 4,818,979 |                 16,198,093 | 334 entries, 12,231.94 KiB |
| Trial    |     13,903,583 / 5,009,459 |                 16,869,015 | 338 entries, 12,234.96 KiB |

These measurements predate removal of the build flag. The earlier ordinary build omitted the renderer and picker. Every build now includes the previously optional picker and lazy renderer. The optional download grew by 670,922 bytes. The 662,571-byte preview chunk appears in the trial offline list and stays outside the service worker precache. Both builds include master’s shared scene changes in this branch. This measures the switch, not a comparison against a separate stock master build.

### Short Ultra introduction sample

One run per backend on the same build before the hair correction. Same fixture, Auto camera, 100% resolution, no automatic replays, 45 warm-up intervals and 180 measured intervals. Count browser animation ticks with canvas activity (GL clear or WebGPU current texture). These are submission proxies. No GPU timestamps or physical presentation telemetry were available.

| Metric                         |        WebGL 2 |         WebGPU |
| ------------------------------ | -------------: | -------------: |
| Play Ball to live stage        |        14.48 s |        21.22 s |
| Active ticks per second        |           68.1 |           53.5 |
| Median / p95 interval          | 14.6 / 15.1 ms | 14.6 / 15.1 ms |
| Intervals over 50 / 100 ms     |          0 / 0 |          3 / 3 |
| Longest interval               |        15.5 ms |       442.1 ms |
| Browser JS heap before / after |  397 / 496 MiB |  473 / 418 MiB |

The trial missed the performance target in this sample. These are independent starts, with different wall times and no exact tick alignment. The heap can include garbage awaiting collection. It excludes GPU allocations. Cached resource entries reported zero transfer bytes, so use build sizes for the download comparison. A sustained run, cold network transfer, physical phones and the owner’s blind moving-clip decision remain outstanding.

## Phone review and follow-up

The owner ran the preview on a phone and reported frequent skips and stationary flags. This is a user report. Our own physical measurements are limited to Windows and NVIDIA. The WebGPU option covers Exhibition TV and the live batting drill. The separate player model used on Teams and batter selection stays on WebGL 2.

- The picker now ships without a build flag. Ordinary TV and Radio startup skip the separate WebGPU file. Selecting it loads the file. The explicit offline TV download saves it for later selection. The latest local file was 664,600 bytes, about 189 kB gzipped.
- A WebGPU scene samples successful draws only. Ignore the first three seconds and reset on pause, background and loading. Foreground freezes count even when longer than two seconds. Suggest WebGL 2 once after two consecutive three-second intervals each under 22 draws per second or each with at least four gaps over 100 ms. The two conditions can alternate. These are initial thresholds for the warning. CPU work, GPU delays and other page activity can all cause skips. The user decides whether to switch. Actual device loss still triggers automatic recovery.
- A hardware-backed Chromium touch test at 390 × 844 deliberately delayed animation callbacks. The notice appeared alongside the score. Tapping **Switch to WebGL 2** restored the game and visible score. Unit tests cover keeping WebGPU, normal 30 and 60 fps pacing and ignoring isolated skips. Batting practice still accepted a swing, paused, recovered from a deliberate device loss and resumed. The warning uses only local frame timing.
- WebGPU now wraps sleeve stripes around each upper arm. New matched day and night frames confirmed the correction. A separate scene using the stadium’s actual flag construction and both materials showed one team design per pole. At 12 mph the frames changed at 0.2 s and 0.4 s. Stopping the clock or removing the wind produced identical successive pictures. The full stadium also drew successfully.
- Covered arms, batting gloves, leather wear, cap seams and bill stitching use the kit and skin material inputs. Spare gloves and loose headgear now use the selected renderer. Model tests cover packed colors and motion treatment. Grip poses, cap deformation, hair and practice net movement retain their existing simulation. This pass does not establish visual parity in every pose. Other differences remain in changing light, grass, ball wear and hair.
- On impact behind home plate, WebGPU keeps the flexible textured net visible where WebGL 2 draws individual cords. Tests compare the moving mesh positions, opacity at the deepest point, return to rest and contact with the simulated ball. Close-up cord detail still differs.

## Review follow-up

- Shared download failures keep their usual retry and update paths. Cancelling native initialization releases the waiting loader and asks Three to dispose of any late device. Abort also cancels pending validation and queue waits. TV and practice stop queued work before building the fresh WebGL canvas. Practice guards preparation and drawing together. Both modes submit a frozen first picture and hold their clocks and controls until the submission passes or a fresh WebGL picture takes over. A floating TV window can submit that frame even when its main tab is hidden.
- Keyboard selection restores the settings button once TV returns. The warning moves below the score on the narrowest screens and returns focus to play after either action.
- Both paths share the sunlight, sunset banks, haze and shadow fit. Reflections on WebGPU still use one capture with live intensity. The visible sky, windows, glass and foliage take live lighting inputs through changes of weather, sunset and replay. The crew draws each batter’s box at its own pace. The plate follows brushing, cast contact shadows account for shade and loose objects retain motion markers.
- The existing reporting path records fixed renderer selections, starts and recovery reasons. Only a validated first live submission counts as a WebGPU start. Performance reports start a new sample on each view change. Compare only Exhibition TV with an FPS value and matched quality. Renderer starts exclude Seat, Eyes and league games. See [usage reports](../../docs/broadcast/analytics.md). No driver message, frame history or personal data is sent. Preview reporting remains disabled.
- Real materials, assembled scenes and selector subscriptions run in integration tests. Unit tests use stand-ins for shader operations and renderer-choice state. The hardware scenarios use the existing test time limit.

## Comparing on a phone

In Picture quality turn on **Show FPS**. In batting practice the same option is under **Pause → Picture, sound and captions**. The preference is local to the browser and site, defaults to off and persists through reloads. No debug console is required. Keep the same camera, play, graphics quality and resolution on each renderer. Manual Low limits TV to 30 draws per second. For an uncapped comparison, use a fixed higher level that runs comfortably on the device. Automatic can change resolution.

Check the renderer name after switching and again after recovery. The readout follows the live canvas and measures active game draws in one-second windows. It skips covered loading, pauses, floating TV and background intervals. During play it includes visible draws while the next batter is prepared. The maximum in milliseconds is the longest interval between two draw completions in the same sample. A dash means the window is still filling. It does not measure GPU execution time, display refresh or physical presentation. Turning it off stops sampling. The readout adds no reporting or frame history.

## Reproduction

In [4.8.0](https://blipit.net/), open Exhibition TV or batting practice and choose **Picture quality → Renderer → Try WebGPU (beta)**. Before selection the beta warning explains possible stuttering and device failures, the default renderer and automatic return to WebGL 2. Reopen Picture quality after loading to confirm **Renderer in use**. Reload to return to WebGL 2.

Build with `yarn build` and run `E2E_WEBGPU=1 yarn playwright test e2e/tests/broadcast-webgpu.spec.ts --project=broadcast --workers=1 --retries=0`. Use a clean profile and local preview server. For the matched frames set `E2E_QUALITY=ultra`, `E2E_FIXED_CAMERA=center_field`, filter on `device loss` and repeat with `E2E_NIGHT=1`. For timings omit the camera override, set `E2E_WEBGPU_TIMING=1` and filter on `intro cadence`. The optional `E2E_CHROMIUM_PATH` selects a dedicated testing executable. Record the adapter and keep software results separate.

## Follow-up after 4.8.0

[WebGPU beta](https://github.com/gumlark/blipit-legends/pull/1004) shipped in [4.8.0](https://github.com/gumlark/blipit-legends/releases/tag/v4.8.0) with WebGL 2 as the default. Staging started batting practice on WebGL 2 without fetching the optional renderer, exposed the beta warning before selection and completed a native WebGPU frame with Show FPS. The owner saw skips on a phone and reported a desktop drop from about 75 to 23 FPS during a hit and zoom out, a different-looking crowd and a brief overlap between the pitcher’s hair and cap. We need matched runs to measure those effects.

### Plan for [PR #1017](https://github.com/gumlark/blipit-legends/pull/1017)

1. Reuse the crowd sheet already loaded by both renderers. WebGPU currently substitutes full bodies for distant spectators on Low and omits extra seats at higher settings. Match the WebGL 2 seat selection, poses, shirts, light and silhouettes with a WebGPU material for the same two-triangle figures. Keep the body fallback when the sheet is unavailable. Restoring attendance may cost work above Low.
2. Account for visible draws and show the longest draw interval alongside the optional FPS reading so a short stall is visible even at a high average. Sample at draw completion on both paths. Ignore hidden windows, pauses, covered loading and scene replacement. Keep the sustained slow-device recommendation and the local preference separate. No new event or stored timing history.
3. Check the cap handoff against the actual lift and return motion. Keep hair tucked while the loose cap still touches the head, then let the existing bare appearance take over. Check forward and reverse seeks, gloves, the bare interval, and detail changes and replay. Leave thrown gear, animation timing, physics and the shared jersey data alone.

### Acceptance and rollback

- Match the same play, camera, crowd, lighting, quality and drawing size. Confirm a hardware device and completed draw on WebGPU. Compare distant fan counts and triangles on Low, and measure a fixed uncapped quality separately. Include the first view, wide view, median, p95, longest gap and intervals over 100 ms. Keep screenshots out of timing runs. Report inconclusive evidence as such.
- Use focused tests and matched detail views. Verify that the FPS reading resets across pause and renderer changes, stays inside a phone viewport and remains off by default. Keep device loss recovery on a new WebGL canvas. Distinguish desktop, touch emulation and physical phone results.
- Keep this work separate from the beta release. The owner decides on any later release or change of default. Roll back by reverting the affected changes. Selecting WebGL 2 or reloading remains the immediate workaround for WebGPU issues. No new dependencies, game decisions, replay data, analytics or save changes.

### Reproducing contact timing locally

Start the local Vite dev server on port 5173, then run `E2E_WEBGPU=1 E2E_WEBGPU_HIT=1 E2E_QUALITY=medium yarn playwright test e2e/tests/broadcast-webgpu.spec.ts --project=broadcast --workers=1 --retries=0 --grep 'ball in play cadence'`. This comparison uses the development-only scene handle. Keep the browser in the foreground. Each fresh game uses seed text 37, Lakewood at Riverside, with automatic cameras and replays off. For a fixed wide shot set `E2E_FIXED_CAMERA=wide`.

Check the sequence, outcome, contact, direction, camera mode, speed, quality, CSS and buffer size before comparing. The sample begins with the last draw before contact and ends three game seconds after contact. The angle ranges show how much the lens changed. Calls and triangles are peak Three.js counters. Timings include the browser's work between returns from scene rendering. They cannot isolate GPU execution, actual presentation or the cost of development mode. A software adapter or an interrupted sample fails this comparison.
