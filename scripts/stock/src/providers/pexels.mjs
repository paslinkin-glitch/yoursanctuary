import {
  collectTags,
  makeCandidate,
  sourceLicense,
} from './common.mjs';
import { normalizeFilters } from '../filters.mjs';
import { compactQuery, parseNumber } from '../util.mjs';

export const id = 'pexels';

function bestFile(hit, filters) {
  const activeFilters = normalizeFilters(filters);
  const files = (hit.video_files || [])
    .filter((file) => String(file.file_type || '').toLowerCase() === 'video/mp4')
    .filter((file) => file.link && parseNumber(file.width) > 0 && parseNumber(file.height) > 0)
    .map((file) => {
      const width = parseNumber(file.width);
      const height = parseNumber(file.height);
      const sizeBytes = parseNumber(file.size);
      const shortSide = Math.min(width, height);
      const sizeOk = !activeFilters.maxSourceBytes || !sizeBytes || sizeBytes <= activeFilters.maxSourceBytes;
      const portraitOk = !activeFilters.requirePortrait || height > width;
      const qualityOk = shortSide >= activeFilters.minShortSide && portraitOk;
      return {
        ...file,
        width,
        height,
        sizeBytes,
        shortSide,
        sizeOk,
        qualityOk,
        pixels: width * height,
      };
    });
  files.sort((a, b) => {
    return (Number(b.sizeOk) - Number(a.sizeOk))
      || (Number(b.qualityOk) - Number(a.qualityOk))
      || (b.shortSide - a.shortSide)
      || (b.pixels - a.pixels)
      || (a.sizeBytes - b.sizeBytes);
  });
  return files[0] || null;
}

export async function search({ source, query, limit, http, env = process.env, filters = {} }) {
  const key = String(env.PEXELS_API_KEY || '').trim();
  if (!key) throw new Error('PEXELS_API_KEY is not set');
  const activeFilters = normalizeFilters(filters);
  const params = new URLSearchParams({
    query: compactQuery(query, 3),
    per_page: String(Math.min(80, Math.max(limit * 2, 10))),
    page: '1',
  });
  if (activeFilters.requirePortrait) params.set('orientation', 'portrait');
  const payload = await http.json(
    'https://api.pexels.com/videos/search?' + params.toString(),
    { headers: { Authorization: key } },
  );
  const found = [];
  for (const hit of (payload.videos || []).slice(0, limit)) {
    const file = bestFile(hit, filters);
    if (!file) continue;
    const aiFlag = hit.ai_generated === true || hit.is_ai_generated === true || hit.isAiGenerated === true;
    const tags = collectTags(hit.tags, hit.user?.name, aiFlag ? 'AI-generated' : '');
    found.push(makeCandidate(source, query, {
      id: String(hit.id || ''),
      title: tags.join(', ') || `Pexels video ${hit.id || ''}`,
      description: String(hit.description || ''),
      tags,
      pageUrl: String(hit.url || ''),
      directUrl: String(file.link || ''),
      author: String(hit.user?.name || 'Pexels'),
      width: file.width,
      height: file.height,
      durationSeconds: parseNumber(hit.duration),
      sizeBytes: file.sizeBytes,
      license: sourceLicense(
        source,
        'Pexels: no resale of unaltered clips; identifiable people and trademarks keep their own restrictions.',
      ),
      variant: `pexels:${file.quality || 'mp4'}`,
      originVerified: true,
    }));
  }
  return found;
}
