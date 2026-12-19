const AI_PATTERNS = [
  /\bai[- ]generated\b/i,
  /\bai[- ](?:created|synthesi[sz]ed|avatar|video|clip|footage|film|assisted)\b/i,
  /\b(?:generated|made|created|produced) (?:by|with|using) (?:ai|artificial intelligence|generative ai|a generative model)\b/i,
  /\b(?:midjourney|stable diffusion|dall[- ]?e(?:\s*\d+)?|runwayml|runway gen[- ]?\d+|sora ai|openai sora|google veo|veo\s?\d+|kling ai|kling v\d+|pika labs|pika\.art|luma dream machine|synthesia|heygen)\b/i,
  /\bdeepfake\b/i,
  /\btext[- ]to[- ]video\b/i,
  /\bimage[- ]to[- ]video\b/i,
  /\bsynthetic (?:video|footage|media|imagery)\b/i,
  /\bfacially synthesized\b/i,
  /\bgenerative (?:ai|video|media)\b/i,
  /\b(?:сгенерирован\w*|создан\w*) (?:ии|нейросет\w*|искусственным интеллектом)\b/i,
];

const PREVIEW_PATH_PATTERNS = [
  /(?:^|[/._-])preview(?:[/._-]|$)/i,
  /(?:^|[/._-])watermark(?:ed)?(?:[/._-]|$)/i,
  /(?:^|[/._-])sample(?:[/._-]|$)/i,
  /(?:^|[/._-])trailer(?:[/._-]|$)/i,
  /(?:^|[/._-])teaser(?:[/._-]|$)/i,
  /(?:^|[/._-])poster(?:[/._-]|$)/i,
  /(?:^|[/._-])thumbnail(?:[/._-]|$)/i,
  /~(?:preview|small|mobile|thumb)\b/i,
  /(?:^|[/._-])(?:144p|240p|360p|480p)(?=[/._-]|$)/i,
];

export const DEFAULT_FILTERS = Object.freeze({
  minShortSide: 540,
  preferredShortSide: 720,
  minDurationSeconds: 3,
  maxDurationSeconds: 900,
  requirePortrait: true,
  requireLicense: true,
  maxSourceBytes: 300 * 1024 * 1024,
});

export function normalizeFilters(overrides = {}) {
  const filters = { ...DEFAULT_FILTERS, ...overrides };
  filters.minShortSide = Number(filters.minShortSide) || 0;
  filters.preferredShortSide = Math.max(
    filters.minShortSide,
    Number(filters.preferredShortSide) || 0,
  );
  filters.minDurationSeconds = Number(filters.minDurationSeconds) || 0;
  filters.maxDurationSeconds = Number(filters.maxDurationSeconds) || 0;
  filters.maxSourceBytes = Number(filters.maxSourceBytes) || 0;
  filters.requirePortrait = filters.requirePortrait !== false;
  filters.requireLicense = filters.requireLicense !== false;
  return filters;
}

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function firstText(...values) {
  for (const value of values) {
    if (Array.isArray(value)) {
      const joined = value.map(clean).filter(Boolean).join(' | ');
      if (joined) return joined;
    } else {
      const text = clean(value);
      if (text) return text;
    }
  }
  return '';
}

function ccLabelFromUrl(url) {
  const value = String(url || '').toLowerCase();
  const version = (value.match(/\/(\d+\.\d+)(?:\/|$)/) || [])[1];
  if (/publicdomain\/zero/.test(value)) return 'CC0';
  if (/publicdomain\/mark/.test(value)) return 'Public Domain Mark';
  if (/licenses\/publicdomain\//.test(value)) return 'Public Domain';
  if (/licenses\/by-sa/.test(value)) return 'CC BY-SA' + (version ? ' ' + version : '');
  if (/licenses\/by\/?/.test(value)) return 'CC BY' + (version ? ' ' + version : '');
  if (/licenses\/by-nc/.test(value)) return 'CC BY-NC' + (version ? ' ' + version : '');
  if (/licenses\/by-nd/.test(value)) return 'CC BY-ND' + (version ? ' ' + version : '');
  return '';
}

/**
 * Decide whether a licence permits commercial use and adaptation.
 * Unknown or ambiguous licences are rejected: a clean pool is more useful
 * than a silently non-commercial or non-derivative clip.
 */
export function evaluateLicense(input = {}) {
  const name = firstText(input.name, input.label);
  const url = firstText(input.url, input.licenseUrl);
  const code = firstText(input.code);
  const usageTerms = firstText(input.usageTerms);
  const rights = firstText(input.rights);
  const categories = firstText(input.categories);
  const notes = firstText(input.notes);
  const nonFreeValue = typeof input.nonFree === 'boolean'
    ? input.nonFree
    : /^(?:true|1|yes|y)$/i.test(String(input.nonFree ?? '').trim());
  const nonFree = nonFreeValue
    || /\bnon[- ]?free\b/i.test(String(input.nonFree || ''));
  const reviewNeeded = input.reviewNeeded === true
    || /license review needed|copyright violation|copyright problem|needs? (?:a )?licen[cs]e review/i.test(categories);
  const text = [name, code, usageTerms, rights, categories, notes, url].join(' | ');
  const lower = text.toLowerCase();
  const derived = ccLabelFromUrl(url);
  const label = name || usageTerms || rights || derived || code || 'unknown';

  const base = {
    name,
    label,
    url,
    code,
    commercial: false,
    adaptation: false,
    attribution: false,
    shareAlike: false,
    obligations: [],
    notes,
    reason: '',
  };

  if (!text.trim() || /^unknown$/i.test(label)) {
    return { ...base, allowed: false, reason: 'license_unknown' };
  }
  if (reviewNeeded) {
    return { ...base, allowed: false, reason: 'license_review_required' };
  }
  if (nonFree || /\bnon[- ]?free\b/i.test(text) || /\bfair use\b/i.test(text)) {
    return { ...base, allowed: false, reason: 'license_nonfree' };
  }
  if (/\beditorial use only\b/i.test(text) || /\beditorial purposes only\b/i.test(text)) {
    return { ...base, allowed: false, reason: 'license_editorial_only' };
  }
  if (/\besa standard licen[cs]e\b/i.test(text)) {
    return { ...base, allowed: false, reason: 'license_esa_standard' };
  }
  if (/\ball rights reserved\b/i.test(text) || (/\bcopyright(?:ed)?\b/i.test(text) && /\breserved\b/i.test(text))) {
    return { ...base, allowed: false, reason: 'license_all_rights_reserved' };
  }

  const nonCommercial = /\bnon[- ]?commercial\b/i.test(text)
    || /\bby[- ]?nc(?:[- ]?(?:sa|nd))?\b/i.test(text)
    || /\bnc[- ]?(?:sa|nd)\b/i.test(text);
  const noDerivatives = /\bno[- ]?derivatives?\b/i.test(text)
    || /\bby[- ]?nd\b/i.test(text)
    || /\bnd[- ]?sa\b/i.test(text);

  if (nonCommercial) {
    return {
      ...base,
      adaptation: !noDerivatives,
      allowed: false,
      reason: 'license_noncommercial',
    };
  }
  if (noDerivatives) {
    return {
      ...base,
      commercial: true,
      adaptation: false,
      allowed: false,
      reason: 'license_noderivatives',
    };
  }

  const isCcbysa = /\bcc[ -]?by[ -]?sa\b/i.test(text) || /licenses\/by-sa/i.test(url) || /^cc-by-sa/i.test(code);
  const isCcby = /\bcc[ -]?by\b/i.test(text) || /licenses\/by\/?/i.test(url) || /^cc-by-/i.test(code);
  const isCcc0 = /\bcc0\b/i.test(text) || /\bcc[- ]zero\b/i.test(text)
    || /publicdomain\/zero/i.test(url) || /^cc0$/i.test(code);
  const isPublicDomain = (/\bpublic domain\b/i.test(text) && !/\bnot public domain\b/i.test(text))
    || /publicdomain\/(?:mark|zero)/i.test(url)
    || /licenses\/publicdomain\//i.test(url)
    || /^(?:pd|publicdomain)(?:-|$)/i.test(code)
    || derived === 'Public Domain Mark';
  const isCreativeCommonsAttribution = /\bcreative commons\b/i.test(text)
    && /\battribution\b/i.test(text)
    && !/\bby[- ]?nc\b|\bnon[- ]?commercial\b|\bby[- ]?nd\b|\bno[- ]?derivatives?\b/i.test(text);

  if (isCcc0 || isPublicDomain) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      allowed: true,
      label: label === 'unknown' ? (isCcc0 ? 'CC0' : 'Public Domain') : label,
    };
  }

  if (isCcbysa || isCcby || isCreativeCommonsAttribution) {
    const shareAlike = isCcbysa || /\bshare[- ]?alike\b/i.test(text) || /\bsa\b/i.test(code);
    return {
      ...base,
      commercial: true,
      adaptation: true,
      attribution: true,
      shareAlike,
      allowed: true,
      obligations: shareAlike ? ['attribution', 'share-alike'] : ['attribution'],
      label: label === 'unknown' ? (derived || (shareAlike ? 'CC BY-SA' : 'CC BY')) : label,
    };
  }

  if (/\bnasa media usage guidelines\b/i.test(text)) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      attribution: true,
      allowed: true,
      obligations: ['attribution', 'no-endorsement', 'no-logo', 'third-party-review'],
    };
  }

  if (/\bpexels licen[cs]e\b/i.test(text)) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      allowed: true,
      obligations: ['platform-terms'],
      notes: firstText(notes, 'Pexels: no resale of unaltered clips; identifiable people and trademarks keep their own restrictions.'),
    };
  }
  if (/\bpixabay content licen[cs]e\b/i.test(text)) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      allowed: true,
      obligations: ['platform-terms'],
      notes: firstText(notes, 'Pixabay: no redistribution of unaltered clips as stock; identifiable people and trademarks keep their own restrictions.'),
    };
  }
  if (/\bmixkit free licen[cs]e\b/i.test(text)) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      allowed: true,
      obligations: ['platform-terms'],
    };
  }
  if (/\bcoverr licen[cs]e\b/i.test(text)) {
    return {
      ...base,
      commercial: true,
      adaptation: true,
      allowed: true,
      obligations: ['platform-terms'],
    };
  }

  return { ...base, allowed: false, reason: 'license_unknown' };
}

function collectText(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(collectText).join(' ');
  if (typeof value === 'object') {
    if (value instanceof URL) return value.toString();
    return Object.values(value).map(collectText).join(' ');
  }
  return String(value);
}

function stripMarkup(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findAiSignal(...values) {
  const text = stripMarkup(values.map(collectText).join(' '));
  if (!text) return '';
  for (const pattern of AI_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return '';
}

export function findPreviewSignal({ directUrl = '', variant = '', title = '' } = {}) {
  let pathname = String(directUrl || '');
  try {
    pathname = new URL(pathname).pathname;
  } catch {
    // A relative or unusual URL still gets checked as plain text.
  }
  const text = [pathname, variant, title].join(' ');
  for (const pattern of PREVIEW_PATH_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  if (/\bpreview\b/i.test(variant)) return 'preview';
  return '';
}

export function widthXHeight(width, height) {
  return Number(width) > 0 && Number(height) > 0 ? `${Number(width)}x${Number(height)}` : 'unknown';
}

function formatSeconds(value) {
  return Number(value).toFixed(2);
}

/**
 * Evaluate a candidate before any byte of media is downloaded.
 * The order is intentional: a bad licence/AI signal is the clearest audit
 * reason even when the candidate also has a low resolution.
 */
export function evaluateCandidate(candidate = {}, filterOverrides = {}) {
  const filters = normalizeFilters(filterOverrides);
  const width = Number(candidate.width) || 0;
  const height = Number(candidate.height) || 0;
  const duration = Number(candidate.durationSeconds) || 0;
  const size = Number(candidate.sizeBytes) || 0;
  const shortSide = width > 0 && height > 0 ? Math.min(width, height) : 0;

  const licenseInput = typeof candidate.license === 'string'
    ? { name: candidate.license }
    : (candidate.license || {});
  const license = evaluateLicense(licenseInput);
  const aiSignal = findAiSignal(
    candidate.title,
    candidate.description,
    candidate.tags,
    candidate.author,
  );
  const previewSignal = findPreviewSignal({
    directUrl: candidate.directUrl,
    variant: candidate.variant,
    title: '',
  });

  const base = {
    accepted: false,
    reason: '',
    qualityTier: 'unknown',
    license,
    aiSignal,
    previewSignal,
    score: 0,
  };

  if (filters.requireLicense && !license.allowed) {
    return { ...base, reason: `license:${license.reason}` };
  }
  if (aiSignal) {
    return { ...base, reason: `ai_generated:${aiSignal}` };
  }
  if (previewSignal) {
    return { ...base, reason: `preview_variant:${previewSignal}` };
  }
  if (!candidate.directUrl) {
    return { ...base, reason: 'no_direct_file_url' };
  }
  if (!/^https:\/\//i.test(String(candidate.directUrl))) {
    return { ...base, reason: 'insecure_file_url' };
  }
  if (!width || !height) {
    return { ...base, reason: 'dimensions_unknown' };
  }
  if (shortSide < filters.minShortSide) {
    return {
      ...base,
      reason: `low_resolution:${width}x${height}:short_side_${shortSide}`,
      qualityTier: 'rejected',
    };
  }
  if (filters.requirePortrait && height <= width) {
    return { ...base, reason: `not_portrait:${width}x${height}` };
  }
  if (!duration) {
    return { ...base, reason: 'duration_unknown' };
  }
  if (duration < filters.minDurationSeconds) {
    return { ...base, reason: `too_short:${formatSeconds(duration)}s` };
  }
  if (filters.maxDurationSeconds && duration > filters.maxDurationSeconds) {
    return { ...base, reason: `too_long:${formatSeconds(duration)}s` };
  }
  if (filters.maxSourceBytes && size > filters.maxSourceBytes) {
    return { ...base, reason: `too_heavy:${Math.round(size / 1048576)}MB` };
  }

  const preferred = shortSide >= filters.preferredShortSide;
  const score = shortSide * (preferred ? 2 : 1) + Math.round((width * height) / 100000);
  return {
    ...base,
    accepted: true,
    qualityTier: preferred ? 'preferred' : 'minimum',
    score,
  };
}
