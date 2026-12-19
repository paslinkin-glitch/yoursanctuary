import {
  collectTags,
  makeCandidate,
} from './common.mjs';
import {
  evaluateLicense,
  normalizeFilters,
  findPreviewSignal,
} from '../filters.mjs';
import {
  parseClock,
  parseNumber,
  sourceQueryWords,
} from '../util.mjs';

export const id = 'internetarchive';

function asText(value) {
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(' | ');
  return String(value ?? '').trim();
}

function buildDownloadUrl(identifier, name) {
  return 'https://archive.org/download/'
    + encodeURIComponent(identifier)
    + '/'
    + String(name).split('/').map(encodeURIComponent).join('/');
}

function fileFacts(file) {
  return {
    name: String(file.name || ''),
    format: String(file.format || ''),
    width: parseNumber(file.width),
    height: parseNumber(file.height),
    durationSeconds: parseClock(file.length),
    sizeBytes: parseNumber(file.size),
  };
}

export function pickArchiveFile(files, filters = {}) {
  const activeFilters = normalizeFilters(filters);
  const candidates = [];
  for (const file of files || []) {
    const facts = fileFacts(file);
    if (!/\.(?:mp4|m4v)$/i.test(facts.name)) continue;
    if (!/mp4|h\.?264|mpeg4/i.test(facts.format) && !/\.mp4$/i.test(facts.name)) continue;
    if (findPreviewSignal({ directUrl: buildDownloadUrl('x', facts.name), variant: facts.name })) {
      continue;
    }
    if (!facts.width || !facts.height) continue;
    const shortSide = Math.min(facts.width, facts.height);
    const sizeOk = !activeFilters.maxSourceBytes || facts.sizeBytes <= activeFilters.maxSourceBytes;
    const portraitOk = !activeFilters.requirePortrait || facts.height > facts.width;
    const resolutionOk = shortSide >= activeFilters.minShortSide;
    const durationOk = facts.durationSeconds >= activeFilters.minDurationSeconds;
    candidates.push({
      ...facts,
      shortSide,
      sizeOk,
      qualityOk: resolutionOk && portraitOk && durationOk,
      pixels: facts.width * facts.height,
    });
  }
  candidates.sort((a, b) => {
    return (Number(b.sizeOk) - Number(a.sizeOk))
      || (Number(b.qualityOk) - Number(a.qualityOk))
      || (b.shortSide - a.shortSide)
      || (b.pixels - a.pixels)
      || (a.sizeBytes - b.sizeBytes);
  });
  return candidates[0] || null;
}

export async function search({ source, query, limit, http, filters = {}, warn = () => {} }) {
  const terms = sourceQueryWords(query, 3);
  if (!terms.length) terms.push('nature');
  const q = [
    'collection:(opensource_movies OR stock_footage OR prelinger OR avgeeks OR nasa)',
    'mediatype:movies',
    '(' + terms.join(' AND ') + ')',
    'format:(MPEG4 OR h.264)',
    '(licenseurl:* OR rights:*)',
  ].join(' AND ');
  const params = new URLSearchParams();
  params.append('q', q);
  for (const field of [
    'identifier', 'title', 'licenseurl', 'creator', 'collection', 'description',
    'subject', 'rights', 'downloads',
  ]) {
    params.append('fl[]', field);
  }
  params.set('rows', String(Math.min(50, Math.max(limit * 2, 6))));
  params.set('page', '1');
  params.set('output', 'json');
  params.append('sort[]', 'downloads desc');
  const payload = await http.json('https://archive.org/advancedsearch.php?' + params.toString());
  const docs = payload?.response?.docs || [];
  const found = [];

  for (const doc of docs.slice(0, Math.max(limit * 2, 6))) {
    const identifier = String(doc.identifier || '').trim();
    if (!identifier) continue;
    const licenseUrl = asText(doc.licenseurl);
    const rights = asText(doc.rights);
    const license = {
      name: rights,
      url: licenseUrl,
      rights,
      notes: 'Internet Archive item metadata; licence is checked per item.',
    };
    const title = asText(doc.title) || identifier;
    const base = {
      id: identifier,
      title,
      description: asText(doc.description),
      tags: collectTags(doc.subject, doc.collection),
      pageUrl: 'https://archive.org/details/' + encodeURIComponent(identifier),
      license,
      variant: 'unresolved',
      author: asText(doc.creator),
    };
    const decision = evaluateLicense(license);
    if (!decision.allowed) {
      found.push(makeCandidate(source, query, base));
      continue;
    }

    try {
      const metadata = await http.json('https://archive.org/metadata/' + encodeURIComponent(identifier));
      const file = pickArchiveFile(metadata?.files || [], filters);
      if (!file) {
        found.push(makeCandidate(source, query, base));
        continue;
      }
      found.push(makeCandidate(source, query, {
        ...base,
        width: file.width,
        height: file.height,
        durationSeconds: file.durationSeconds,
        sizeBytes: file.sizeBytes,
        directUrl: buildDownloadUrl(identifier, file.name),
        variant: `archive:${file.name}`,
        originVerified: true,
      }));
    } catch (error) {
      warn(`archive item ${identifier} failed: ${error.message}`);
      found.push(makeCandidate(source, query, base));
    }
  }
  return found.slice(0, limit);
}
