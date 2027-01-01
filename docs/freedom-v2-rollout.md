# Freedom v2 — controlled release candidate (2027-01-01)

Status: DRAFT, not authorized for production deployment. The default behavior remains the existing 60-scene route. The new route is opt-in via `?freedomV2=1`. Do not enable it for users, upload the assets, or merge this PR before release approval and the checks below.

## Exact content
- Six five-scene episodes, always Persona / Shadow / Trickster / Anima-Animus / Self within each. Five movable blocks shuffled; the threshold episode is fixed at positions 16–20 with the approved interactive photo on scene 20. The other 10 scenes continue after selection of Continue or an ordinary upward swipe.
- 12 existing S3 scenes (two quality variants each). 18 additional scenes, 36 prepared MP4 files. The 1080p and 720p versions are exactly the reviewed lab masters. No audio is embedded in those files.
- The existing player, buffer, sound engine, Journey/Stars catalogues, and production analytics behavior are untouched. A new isolated playlist module and a guarded choice overlay are integrated into the current production app (including PR #46).
- Existing 60-scene logic is preserved and remains the default. No APK or Android changes. Cache version 243 includes the new module and preserves the rest of the shell.

## Assets and licensing
`docs/freedom-v2-assets.json` records source, license label, size, content hash, and unique destination key. A license label recorded for the laboratory is NOT blanket authorization to redistribute standalone stock files publicly. Review rights for the actual interactive creative work before enabling the public route. Pexels https://www.pexels.com/terms-of-service/ and Pixabay https://pixabay.com/service/license-summary/ restrict standalone redistribution; Mixkit https://mixkit.co/license/ distinguishes free and restricted licenses. Inspect the train clip's identifiable branding before release. Preserve existing photographer/source credits as applicable. Do not upload clip masters to this public repository.

## Staged rollout (after approval)
1. In the approved private laboratory checkout, run:
   ```
   python scripts/prepare_freedom_v2.py --media-dir <lab>/dist/freedom-balance/media --output /tmp/freedom-v2-media.tar
   ```
   Verify SHA-256 and 36 asset variants. Keep the media archive private.
2. Run the staging verifier (dry run):
   ```
   python scripts/stage_freedom_v2_media.py --media-dir <lab>/dist/freedom-balance/media
   ```
   Only after owner approval and rights clearance, repeat with `--apply --confirm-release-rights`. The uploader is fail-closed, validates hashes, refuses conflicting objects, and checks Range support. Upload only the new keys under `new_relise_v2/freedom_dramaturgy_20270101/` using authorized production credentials. Never overwrite the existing media; check integrity and range support. Do not enable v2 until every required file is available.
3. Re-run the app regression, standalone choice/route and mobile playback checks. On a real phone check buffering with real Wi-Fi and slow mobile data: compressed 720p files can peak at 5.31 Mbit/s, unsuitable for a 1.5 Mbit/s link. Optimize only the low-resolution variants if necessary, re-check visual quality, and update manifest hashes. The approved 1080p masters must remain unchanged.
4. Publish the v243 shell in an approved maintenance step using the existing `scripts/deploy_app.py --apply` with a fresh backup directory. Include the exact changed shell files: index.html, app.js, style.css, sw.js, manifest.json, diagnostics.js, freedom-v2.js. Do not publish the lab or unrelated files. Current web default remains existing until opt-in validation. Verify new cache installation and old app entry, and visit `?app=1&route=fate&freedomV2=1&verify=1` to exercise all 30 scenes, scene-20 buttons, and both alternate routes.
5. After acceptance, separately enable default through the feature flag (retain `freedomV2=0` rollback). Confirm old Android APK behavior independently; installed standalone builds may need a separate release.

## Rollback
Disable the v2 flag; revert only the v243 shell diff or restore the backed-up shell with the established deploy procedure. Keep original S3 objects unchanged. Leave staged new objects in place until a separate cleanup is approved.
