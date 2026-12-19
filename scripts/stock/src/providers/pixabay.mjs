import {
  collectTags,
  makeCandidate,
  sourceLicense,
} from './common.mjs';
import { normalizeFilters } from '../filters.mjs';
import { compactQuery, parseNumber } from '../util.mjs';

export const id = 'pixabay';

function bestFile(hit, filters) {
  const activeFilters = normalizeFilters(filters);
  const variants = [];
  for (const name of ['large', 'medium', 'small', 'tiny']) {
    const file = hit.videos?.[name];
    if (!file?.url) continue;
    const width = parseNumber(file.width);
    const height = parseNumber(file.height);
    if (!width || !height) continue;
    const sizeBytes = parseNumber(file.size);
    const shortSide = Math.min(width, height);
    const sizeOk = !activeFilters.maxSourceBytes || !sizeBytes || sizeBytes <= activeFilters.maxSourceBytes;
    const portraitOk = !activeFilters.requirePortrait || height > width;
    const qualityOk = shortSide >= activeFilters.minShortSide && portraitOk;
    variants.push({
      ...file,
      width,
      height,
      sizeBytes,
      shortSide,
      sizeOk,
      qualityOk,
      pixels: width * height,
    });
  }
  variants.sort((a, b) => {
    return (Number(b.sizeOk) - Number(a.sizeOk))
      || (Number(b.qualityOk) - Number(a.qualityOk))
      || (b.shortSide - a.shortSide)
      || (b.pixels - a.pixels)
      || (a.sizeBytes - b.sizeBytes);
  });
  return variants[0] || null;
}

export async function search({ source, query, limit, http, env = process.env, filters = {} }) {
  const key = String(env.PIXABAY_API_KEY || '').trim();
  if (!key) throw new Error('PIXABAY_API_KEY is not set');
  const params = new URLSearchParams({
    key,
    q: compactQuery(query, 5),
    per_page: String(Math.min(200, Math.max(limit * 2, 20))),
    safesearch: 'true',
    video_type: 'film',
    order: 'latest',
  });
  const payload = await http.json('https://pixabay.com/api/videos/?' + params.toString());
  const found = [];
  for (const hit of (payload.hits || []).slice(0, limit)) {
    const file = bestFile(hit, filters);
    if (!file) continue;
    const aiFlag = hit.ai_generated === true || hit.is_ai_generated === true || hit.isAiGenerated === true;
    const tags = collectTags(hit.tags, hit.user, aiFlag ? 'AI-generated' : '');
    found.push(makeCandidate(source, query, {
      id: String(hit.id || ''),
      title: tags.join(', ') || `Pixabay video ${hit.id || ''}`,
      description: String(hit.tags || ''),
      tags,
      pageUrl: String(hit.pageURL || ''),
      directUrl: String(file.url || ''),
      author: String(hit.user || 'Pixabay'),
      width: file.width,
      height: file.height,
      durationSeconds: parseNumber(hit.duration),
      sizeBytes: file.sizeBytes,
      license: sourceLicense(
        source,
        'Pixabay: no redistribution of unaltered clips as stock; identifiable people and trademarks keep their own restrictions.',
      ),
      variant: 'pixabay:video',
      originVerified: /^cdn\.pixabay\.com\/(?:photo|video)\/(?:19\d{2}|20(?:0\d|1\d|20|21))\//.test(String(file.url || '')),
    }));
  }
  return found;
}
