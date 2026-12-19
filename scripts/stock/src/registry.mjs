import * as archive from './providers/archive.mjs';
import * as esa from './providers/esa.mjs';
import * as nasa from './providers/nasa.mjs';
import * as pexels from './providers/pexels.mjs';
import * as pixabay from './providers/pixabay.mjs';
import * as wikimedia from './providers/wikimedia.mjs';

const CHECKED_AT = '2026-12-18';

export const SOURCES = [
  {
    id: 'wikimedia',
    name: 'Wikimedia Commons',
    group: 'archive',
    priority: 1,
    mode: 'auto',
    enabled: true,
    requiresEnv: [],
    provider: wikimedia,
    license: 'Per file: CC BY, CC BY-SA, CC0 or public domain; NC/ND and unreviewed files are rejected',
    licenseUrl: 'https://commons.wikimedia.org/wiki/Commons:Licensing',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'MediaWiki API: action=query&prop=videoinfo&generator=search; filetype:video.',
      directDownload: 'Original file URL from videoinfo; transcodes are listed by the API but the original is preferred.',
      licensePolicy: 'Metadata LicenseShortName/License/LicenseUrl/UsageTerms. Files with "License review needed", NC, ND, fair use or unknown terms are rejected.',
      maxResolution: 'Original resolution (up to 4K and above on existing files).',
      vertical: 'Read from videoinfo width/height. Native vertical videos exist but are a minority.',
      aiSignals: 'Heuristic scan of title, description and categories; Commons category markers and "AI-generated" wording are detected.',
      notes: 'Search API can intermittently answer cirrussearch-too-busy-error; the client retries and the provider is isolated from the rest of the run.',
    },
  },
  {
    id: 'nasa',
    name: 'NASA Image and Video Library',
    group: 'archive',
    priority: 2,
    mode: 'auto',
    enabled: true,
    requiresEnv: [],
    provider: nasa,
    license: 'NASA Media Usage Guidelines',
    licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'images-api.nasa.gov/search?media_type=video; asset manifest per nasa_id.',
      directDownload: 'images-assets.nasa.gov original MP4/MOV (the ~orig asset). Preview/small/mobile variants are ignored.',
      licensePolicy: 'NASA content generally is not subject to US copyright; commercial/editorial use must not imply endorsement. Third-party material, logos and identifiable people need separate clearance and are risk flags in the report.',
      maxResolution: 'Original master resolution; metadata.json exposes ImageWidth/ImageHeight and QuickTime duration.',
      vertical: 'Read from metadata.json; NASA masters are predominantly landscape.',
      aiSignals: 'Heuristic scan of title, description, keywords and author. Standalone "AI" is not treated as a generation signal.',
      notes: 'Duration and dimensions are verified before download from the original asset metadata.json.',
    },
  },
  {
    id: 'dareful',
    name: 'Dareful',
    group: 'stock',
    priority: 3,
    mode: 'manual',
    enabled: false,
    requiresEnv: [],
    provider: null,
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    blocker: 'Cloudflare returned HTTP 403 on 2026-12-18 for /, /videos, /robots.txt, /sitemap.xml and /wp-json; no public API was found. Bypassing it would require Playwright, which this task forbids.',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'No API or machine-readable export documented; HTML is behind Cloudflare.',
      directDownload: 'Manual browser download only; no stable direct URL was obtainable without solving the challenge.',
      licensePolicy: 'CC BY 4.0 permits commercial use and adaptation with attribution + link to the licence. No automated per-file licence confirmation is available.',
      maxResolution: 'HD and 4K clips advertised; not verified through an automated endpoint.',
      vertical: 'No reliable automated metadata.',
      aiSignals: 'No automated metadata available.',
      notes: 'Kept manual and disabled. A later official API/key or owner-provided export can be added without changing the other providers.',
    },
  },
  {
    id: 'internetarchive',
    name: 'Internet Archive',
    group: 'archive',
    priority: 4,
    mode: 'auto',
    enabled: true,
    requiresEnv: [],
    provider: archive,
    license: 'Per item: CC BY, CC BY-SA, CC0 or public domain; unknown/NC/ND rejected',
    licenseUrl: 'https://archive.org/about/terms.php',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'archive.org/advancedsearch.php JSON; scope: opensource_movies, stock_footage, prelinger, avgeeks, nasa.',
      directDownload: 'archive.org/download/{identifier}/{file}; MP4/M4V derivatives only, preview-named files ignored.',
      licensePolicy: 'licenseurl/rights from item metadata. Items without explicit commercial-and-adaptation permission are rejected instead of inferring a licence from a collection name.',
      maxResolution: 'Per file metadata; original/derived MP4 width, height and length are available in /metadata/{identifier}.',
      vertical: 'Read from file width/height; vertical stock is rare.',
      aiSignals: 'Heuristic scan of title, description and subject tags.',
      notes: 'One metadata request per licensed item; unlicensed items are reported without downloading or metadata fetch.',
    },
  },
  {
    id: 'esa',
    name: 'ESA Multimedia',
    group: 'science',
    priority: 5,
    mode: 'auto',
    enabled: true,
    requiresEnv: [],
    provider: esa,
    license: 'Per item: only explicit CC BY / CC BY-SA / CC0 / public domain; ESA Standard Licence is rejected',
    licenseUrl: 'https://www.esa.int/terms-and-conditions/terms-and-conditions-for-images-and-videos',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'www.esa.int/api/search?category=multimedia&contentType=video&q=...&pageSize=...&page=....',
      directDownload: 'media.esa.int source file from the item page download dropdown; "Preview file" never selected.',
      licensePolicy: 'Most gallery items use the ESA Standard Licence, which excludes commercial use. Only items whose page declares an explicit CC licence pass; the default is rejected.',
      maxResolution: 'Source file advertised per item; dimensions and duration are confirmed with ffprobe before any download.',
      vertical: 'Aspect ratio is probed with ffprobe because the search API does not expose pixel dimensions.',
      aiSignals: 'Heuristic scan of title, description and credits.',
      notes: 'Requires ffprobe on PATH for dimensions. A failed probe becomes dimensions_unknown and is never downloaded.',
    },
  },
  {
    id: 'pexels',
    name: 'Pexels',
    group: 'stock',
    priority: 6,
    mode: 'api_key',
    enabled: true,
    requiresEnv: ['PEXELS_API_KEY'],
    provider: pexels,
    license: 'Pexels License',
    licenseUrl: 'https://www.pexels.com/license/',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'Official video API: api.pexels.com/videos/search (HTML is blocked for datacenter IPs).',
      directDownload: 'video_files[].link, video/mp4 only.',
      licensePolicy: 'Pexels License allows free commercial use and modification; resale of unaltered clips is restricted.',
      maxResolution: 'Largest MP4 returned by the API, normally HD or 4K.',
      vertical: 'API orientation=portrait is used when Reels require portrait.',
      aiSignals: 'API metadata does not expose a trustworthy AI flag; heuristic title/tag scan only.',
      notes: 'Only runs when PEXELS_API_KEY is already present. No key is read from the repository.',
    },
  },
  {
    id: 'pixabay',
    name: 'Pixabay',
    group: 'stock',
    priority: 7,
    mode: 'api_key',
    enabled: true,
    requiresEnv: ['PIXABAY_API_KEY'],
    provider: pixabay,
    license: 'Pixabay Content License',
    licenseUrl: 'https://pixabay.com/service/license-summary/',
    audit: {
      checkedAt: CHECKED_AT,
      search: 'Official video API: pixabay.com/api/videos/.',
      directDownload: 'videos.large/medium/small/tiny URLs; largest passing MP4 is selected.',
      licensePolicy: 'Pixabay Content License allows commercial use and modification, with restrictions on unaltered redistribution.',
      maxResolution: 'Largest variant returned by the API (often 4K).',
      vertical: 'Width/height are read from each API variant and filtered before download.',
      aiSignals: 'API metadata does not expose a trustworthy AI flag; heuristic title/tag scan only.',
      notes: 'Only runs when PIXABAY_API_KEY is already present. The key is kept in the request query and redacted from error URLs.',
    },
  },
];

export const SOURCE_BY_ID = new Map(SOURCES.map((source) => [source.id, source]));

export function requestedSources(ids) {
  if (!ids || !ids.length) return SOURCES;
  const wanted = new Set(ids.map((id) => String(id).trim()).filter(Boolean));
  return SOURCES.filter((source) => wanted.has(source.id));
}

export function skipReason(source, env = process.env) {
  if (!source.enabled) return source.blocker ? 'source_blocked' : 'source_disabled';
  if (source.mode === 'manual' || source.mode === 'disabled') return 'source_mode_' + source.mode;
  if (!source.provider) return 'provider_not_implemented';
  for (const name of source.requiresEnv || []) {
    if (!String(env[name] || '').trim()) return 'missing_env:' + name;
  }
  return '';
}
