import {
  collectTags,
  makeCandidate,
  sourceLicense,
  absoluteHttp,
} from './common.mjs';
import {
  compactQuery,
  parseClock,
  parseNumber,
  parseSizeLabel,
} from '../util.mjs';

export const id = 'nasa';

function parseDimensions(metadata) {
  let width = parseNumber(metadata['QuickTime:SourceImageWidth'] || metadata['QuickTime:ImageWidth']);
  let height = parseNumber(metadata['QuickTime:SourceImageHeight'] || metadata['QuickTime:ImageHeight']);
  if ((!width || !height) && metadata['QuickTime:CleanApertureDimensions']) {
    const match = /(\d+)\s*x\s*(\d+)/i.exec(String(metadata['QuickTime:CleanApertureDimensions']));
    if (match) {
      width = width || parseNumber(match[1]);
      height = height || parseNumber(match[2]);
    }
  }
  return { width, height };
}

export function parseNasaMetadata(payload) {
  const metadata = payload && typeof payload === 'object' ? payload : {};
  const { width, height } = parseDimensions(metadata);
  return {
    width,
    height,
    durationSeconds: parseClock(
      metadata['QuickTime:Duration']
      || metadata['QuickTime:TrackDuration']
      || metadata['QuickTime:MediaDuration'],
    ),
    sizeBytes: parseSizeLabel(metadata['File:FileSize']),
    fps: parseNumber(metadata['QuickTime:VideoFrameRate']),
    format: String(metadata['File:MIMEType'] || ''),
  };
}

export function pickNasaOriginal(links) {
  const media = links
    .map((link) => absoluteHttp(link, 'https://images-assets.nasa.gov/').replace(/^http:\/\//i, 'https://'))
    .filter(Boolean)
    .filter((link) => /\.(?:mp4|mov)(?:$|\?)/i.test(link));
  const original = media.filter((link) => /~orig\.[a-z0-9]+(?:$|\?)/i.test(link));
  if (!original.length) return '';
  original.sort((a, b) => {
    const aMp4 = /\.mp4(?:$|\?)/i.test(a) ? 0 : 1;
    const bMp4 = /\.mp4(?:$|\?)/i.test(b) ? 0 : 1;
    return aMp4 - bMp4;
  });
  return original[0];
}

export async function search({ source, query, limit, http, warn = () => {} }) {
  const url = 'https://images-api.nasa.gov/search?'
    + new URLSearchParams({
      q: compactQuery(query, 4),
      media_type: 'video',
      page_size: String(Math.max(limit, 4)),
    }).toString();
  const payload = await http.json(url);
  const items = payload?.collection?.items || [];
  const found = [];

  for (const item of items.slice(0, limit)) {
    const data = (item.data || [])[0] || {};
    const nasaId = String(data.nasa_id || '');
    if (!nasaId) continue;
    try {
      const asset = await http.json(
        'https://images-api.nasa.gov/asset/' + encodeURIComponent(nasaId),
      );
      const links = (asset?.collection?.items || []).map((entry) => entry.href).filter(Boolean);
      const original = pickNasaOriginal(links);
      if (!original) continue;
      const metadataLink = links.find((link) => /\/metadata\.json$/i.test(link));
      let metadata = {};
      if (metadataLink) {
        metadata = await http.json(
          absoluteHttp(metadataLink, 'https://images-assets.nasa.gov/').replace(/^http:\/\//i, 'https://'),
        );
      }
      const facts = parseNasaMetadata(metadata);
      found.push(makeCandidate(source, query, {
        id: nasaId,
        title: String(data.title || nasaId),
        description: String(data.description || data.description_508 || ''),
        tags: collectTags(data.keywords, data.album, data.location),
        pageUrl: 'https://images.nasa.gov/details-' + encodeURIComponent(nasaId),
        directUrl: original,
        author: String(data.secondary_creator || data.center || 'NASA'),
        width: facts.width,
        height: facts.height,
        durationSeconds: facts.durationSeconds,
        sizeBytes: facts.sizeBytes,
        license: sourceLicense(
          source,
          'NASA guidelines: no endorsement, no logo use; identifiable people and third-party rights need separate clearance.',
        ),
        variant: 'nasa~orig',
        needsProbe: false,
        originVerified: true,
      }));
    } catch (error) {
      warn(`nasa item ${nasaId} failed: ${error.message}`);
    }
  }
  return found;
}
