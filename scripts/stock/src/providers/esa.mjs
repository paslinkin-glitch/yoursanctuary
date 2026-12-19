import {
  absoluteHttp,
  collectTags,
  makeCandidate,
} from './common.mjs';
import {
  compactQuery,
  parseClock,
  parseSizeLabel,
  stripHtml,
} from '../util.mjs';

export const id = 'esa';

function firstMatch(pattern, text, group = 1) {
  const match = pattern.exec(text);
  return match ? match[group] : '';
}

export function parseEsaPage(html, pageUrl = '') {
  const text = String(html || '');
  const licenseBlock = firstMatch(
    /credits-text-license[^>]*>([\s\S]{0,5000}?)<\/p>/i,
    text,
  );
  const licenseAnchor = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(licenseBlock);
  const licenseName = licenseAnchor
    ? stripHtml(licenseAnchor[2])
    : stripHtml(licenseBlock);
  const licenseUrl = licenseAnchor ? absoluteHttp(licenseAnchor[1], pageUrl || 'https://www.esa.int') : '';
  const credits = firstMatch(
    /credits-label">Credits<\/p>\s*<p[^>]*credits-text[^>]*>([\s\S]*?)<\/p>/i,
    text,
  );

  const downloads = [];
  for (const match of text.matchAll(/<a\b[^>]*class="[^"]*download-dropdown__item[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const opening = match[0].slice(0, match[0].indexOf('>') + 1);
    const href = /href="([^"]+)"/i.exec(opening)?.[1];
    if (!href) continue;
    const label = firstMatch(/download-dropdown__item-label">([^<]+)</i, match[1]);
    const sizeLabel = firstMatch(/download-dropdown__item-size">\[?\s*([^\]]+?)\s*\]?</i, match[1]);
    downloads.push({
      url: absoluteHttp(href, pageUrl || 'https://www.esa.int'),
      label: stripHtml(label),
      sizeBytes: parseSizeLabel(sizeLabel),
    });
  }
  const sourceFile = downloads.find((item) => /\bsource\b/i.test(item.label)) || null;
  const previewFile = downloads.find((item) => /\bpreview\b/i.test(item.label)) || null;
  return {
    license: {
      name: licenseName,
      url: licenseUrl,
      notes: 'ESA Multimedia credits; commercial use requires an explicit CC licence or written authorisation.',
    },
    credits: stripHtml(credits),
    sourceFile,
    previewFile,
  };
}

export function parseEsaSearch(payload, { source, query, limit }) {
  const videos = payload?.hits?.videos?.results || [];
  const found = [];
  for (const video of videos.slice(0, limit)) {
    const explore = (video.cta || []).find((entry) => /explore/i.test(entry.label || ''))
      || (video.cta || []).find((entry) => String(entry.url || '').startsWith('/media/'));
    const pageUrl = absoluteHttp(explore?.url || '', 'https://www.esa.int');
    if (!pageUrl) continue;
    found.push({
      video,
      pageUrl,
      description: stripHtml(video.description || ''),
      title: stripHtml(video.title || ''),
      durationSeconds: parseClock(video.length),
    });
  }
  return found;
}

export async function search({ source, query, limit, http, warn = () => {} }) {
  const url = 'https://www.esa.int/api/search?'
    + new URLSearchParams({
      category: 'multimedia',
      contentType: 'video',
      q: compactQuery(query, 4),
      page: '1',
      pageSize: String(Math.min(50, Math.max(limit, 4))),
    }).toString();
  const payload = await http.json(url);
  const results = parseEsaSearch(payload, { source, query, limit });
  const found = [];

  for (const result of results) {
    const base = {
      id: String(result.video.mediaId || ''),
      title: result.title || `ESA video ${result.video.mediaId || ''}`,
      description: result.description,
      tags: collectTags(result.video.kicker?.label, result.video.category),
      pageUrl: result.pageUrl,
      durationSeconds: result.durationSeconds,
      license: {
        name: '',
        url: '',
        notes: 'ESA Multimedia credits; commercial use requires an explicit CC licence or written authorisation.',
      },
      needsProbe: true,
    };
    try {
      const html = await http.text(result.pageUrl);
      const page = parseEsaPage(html, result.pageUrl);
      const file = page.sourceFile || page.previewFile;
      found.push(makeCandidate(source, query, {
        ...base,
        author: page.credits,
        directUrl: file?.url || '',
        sizeBytes: file?.sizeBytes || 0,
        variant: file ? (page.sourceFile ? 'source' : 'preview') : 'unresolved',
        needsProbe: Boolean(file),
        license: page.license,
        originVerified: true,
      }));
    } catch (error) {
      warn(`esa page failed for ${result.pageUrl}: ${error.message}`);
      found.push(makeCandidate(source, query, base));
    }
  }
  return found;
}
