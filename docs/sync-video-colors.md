# Color sync
Bucket referenced by the existing catalogs: digital-sanctuary.
Known prefixes: mp4-1080-new/, mp4-720-new/, mp4-1080-pexels/, mp4-720-pexels/.
These are catalog references, not a live bucket inventory.

Secrets: S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY; optional S3_ENDPOINT (https://s3.twcstorage.ru), S3_REGION (ru-1). Grant ListBucket, GetObject and PutObject only under color_synced/ for writes. No DeleteObject needed.

After merging the workflow into the default branch, open Actions > Sync video colors > Run workflow. Choose a source prefix and dry_run. Three preview files and JSON report are downloadable as color-sync-results; no S3 writes. Use separate prefixes to test HDR and SDR. Then choose full. Empty prefix processes all recognized video extensions, excluding color_synced/. Re-run after timeout; matching source identity and recipe are skipped. Optional root color.cube must be a Rec.709 input/output creative LUT. Changing it invalidates prior results.

HDR PQ and HLG are tone-mapped; compatible Dolby Vision HDR base layers are processed without dynamic Dolby metadata. Unsupported Dolby Vision fails safely. Missing color tags are assumed Rec.709. Automatic brightness/contrast adjustments are bounded and do not replace visual review. Original files are never modified.

## Player rollout
The existing catalogs videos-data.js and videos-pexels.js contain url, url1080, url720. player.js selects these by connection quality. After full processing and visual review, verify each target URL returns HTTP 200/206 with video/mp4 and supports byte ranges. Change only verified URLs, e.g.
https://s3.twcstorage.ru/digital-sanctuary/mp4-1080-new/sc-01.mp4
to
https://s3.twcstorage.ru/digital-sanctuary/color_synced/mp4-1080-new/sc-01.mp4
Keep both quality variants, update size/size720 using output object lengths, check other active release catalogs, bump HTML and service-worker cache versions together, run node scripts/check_app.js --online, test on mobile Wi-Fi and 4G. Roll back by reverting catalog changes. Do not change production links before review. Ensure public-read policy or existing CDN serves the new prefix.
