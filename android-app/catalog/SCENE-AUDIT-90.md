# YOURSANCTUARY — 90-scene verification register

Date: 2026-12-04. Android 0.1.4, exact APK commit ce990615ea727d1c6f8f2ce7f6e430668ed62847.

## Actual results
- 90/90 static records: unique IDs, unique HTTPS source pages, matching declared provider/host and valid path prefix, no credentials/query/fragment, valid stage. This does not establish that a page exists.
- 25 SHADOW / 25 ELEMENT / 20 STILLNESS / 20 HORIZON; 22 Mixkit / 68 Coverr.
- 1/90 workbook clip decoded on emulator: sheet-2, 720x1280, first frame 6775ms after LOAD, stable at 904ms playback position. This is a preview and does not meet Full HD.
- 2026-12-05 user-provided device log (0.1.4): sheet-5 reached STABLE (547 ms playback position, dimensions not logged); sheet-6 reached FRAME and STABLE (720x1280 preview, 710 ms position). Together with sheet-2, 3/90 have confirmed first-frame or stable-playback evidence, from different test environments.
- sheet-7: user log confirms PAGE_RESOLVE_PASS and video track dimensions 1920x1080; rejected as landscape, no rendered frame logged. Earlier HEAD redirect was a different probe.
- sheet-8: PAGE_RESOLVE_PASS and BUFFERING, then superseded by the next selection; no frame. sheet-9: PAGE_RESOLVE starts but no result in the supplied excerpt. Neither is a confirmed playback failure or success.
- 87/90 have no confirmed playback; 0/90 confirmed Full HD; 0/90 tested on a confirmed physical 4G network. User log reports cellular=false, metered=true, validated=true. No network status codes or durations inferred from the log.
- 2 licensed Wikimedia control clips passed first-frame and swipe testing, including simulated 12 Mbit/s; these are not part of the 90.
- Permission for automated bulk testing and direct playback not verified. No bulk fetch of video assets performed for this audit.

## Evidence
- User device log dated 2026-12-05: 0.1.4, scene sheet-9, tokens 4–8; indices cross-checked against the exact 0.1.4 workbook catalogue.
- Exact APK control test: https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47373849126
- First workbook scene: https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47374023019
- Media HEAD redirect: https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47365666392
- Public metadata fields: https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47370463465
- Provider terms: https://coverr.co/terms ; https://mixkit.co/terms/
- Per-scene results: scene-audit-90.csv, original order preserved.

## Acceptance
For each authorized stream: HTTP media response, first decoded frame, correct portrait geometry, actual dimensions and duration, 6s progressing playback, forward/reverse swipe and 4G test. Record failures independently; do not equate a successful page fetch with playback. Release gate remains closed. No API, bulk media downloads, permanent media storage or change to PWA.
