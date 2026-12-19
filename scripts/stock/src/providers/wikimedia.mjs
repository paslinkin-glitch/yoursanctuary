import {
  collectTags,
  isVideoMime,
  makeCandidate,
} from './common.mjs';
import {
  parseClock,
  parseNumber,
  sourceQueryWords,
  stripHtml,
  stripQuery,
} from '../util.mjs';

export const id = 'wikimedia';

function metaValue(meta, key) {
  return stripHtml(meta?.[key]?.value ?? '');
}

export function parseWikimediaSearch(payload, { source, query }) {
  const pages = payload?.query?.pages ?? [];
  const found = [];
  for (const page of Array.isArray(pages) ? pages : []) {
    const info = (page.videoinfo || page.imageinfo || [])[0];
    if (!info) continue;
    const mime = String(info.mime || '');
    if (!isVideoMime(mime)) continue;
    const meta = info.extmetadata || {};
    const licenseName = metaValue(meta, 'LicenseShortName')
      || metaValue(meta, 'UsageTerms')
      || metaValue(meta, 'License');
    const licenseCode = metaValue(meta, 'License');
    const licenseUrl = metaValue(meta, 'LicenseUrl') || source.licenseUrl || '';
    const fileUrl = stripQuery(info.url);
    if (!fileUrl) continue;

    const title = String(page.title || '').replace(/^File:/i, '') || `Wikimedia video ${page.pageid || ''}`;
    const description = metaValue(meta, 'ImageDescription');
    const categories = metaValue(meta, 'Categories');
    const license = {
      name: licenseName,
      url: licenseUrl,
      code: licenseCode !== licenseName ? licenseCode : '',
      usageTerms: metaValue(meta, 'UsageTerms'),
      categories,
      restrictions: metaValue(meta, 'Restrictions'),
      reviewNeeded: /license review needed|copyright violations?|copyright problems?/i.test(
        [categories, title, description].join(' '),
      ),
      nonFree: metaValue(meta, 'NonFree'),
      notes: metaValue(meta, 'Credit'),
    };
    const capturedAt = metaValue(meta, 'DateTimeOriginal');
    const historical = /^(?:19\d{2}|20(?:0\d|1\d|20|21))-/.test(String(info.timestamp || ''));

    found.push(makeCandidate(source, query, {
      id: String(page.pageid || page.title || ''),
      title,
      description,
      tags: collectTags(categories),
      pageUrl: info.descriptionurl
        || `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title || ''))}`,
      directUrl: fileUrl,
      author: metaValue(meta, 'Artist'),
      width: parseNumber(info.width),
      height: parseNumber(info.height),
      durationSeconds: parseNumber(info.duration) || parseClock(metaValue(meta, 'Duration')),
      sizeBytes: parseNumber(info.size),
      license,
      variant: 'original',
      needsProbe: false,
      capturedAt,
      originVerified: Boolean(capturedAt || historical),
    }));
  }
  return found;
}

export async function search({ source, query, limit, http }) {
  const terms = sourceQueryWords(query, 4).join(' ');
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `filetype:video ${terms}`,
    gsrnamespace: '6',
    gsrlimit: String(Math.min(50, Math.max(limit, 10))),
    prop: 'videoinfo',
    viprop: 'url|size|mime|mediatype|derivatives|extmetadata',
    iiextmetadatafilter: [
      'LicenseShortName', 'License', 'LicenseUrl', 'Artist', 'Credit', 'UsageTerms',
      'Categories', 'Restrictions', 'ImageDescription', 'ObjectName', 'DateTimeOriginal',
      'NonFree', 'AttributionRequired', 'Duration',
    ].join('|'),
  });
  const url = 'https://commons.wikimedia.org/w/api.php?' + params.toString();
  const payload = await http.json(url);
  if (payload?.error) {
    throw new Error(`Wikimedia API error: ${payload.error.code || 'unknown'}`);
  }
  return parseWikimediaSearch(payload, { source, query }).slice(0, limit);
}
