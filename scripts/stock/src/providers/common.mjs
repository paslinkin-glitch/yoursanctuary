export function makeCandidate(source, query, fields = {}) {
  return {
    provider: source.id,
    providerName: source.name,
    query,
    id: '',
    title: '',
    description: '',
    tags: [],
    pageUrl: '',
    directUrl: '',
    author: '',
    width: 0,
    height: 0,
    durationSeconds: 0,
    sizeBytes: 0,
    license: {},
    variant: '',
    mediaType: 'video',
    needsProbe: false,
    ...fields,
  };
}

export function sourceLicense(source, notes = '') {
  return {
    name: source.license || '',
    url: source.licenseUrl || '',
    notes,
  };
}

export function absoluteHttp(url, base) {
  const value = String(url || '').trim();
  if (!value) return '';
  try {
    return new URL(value, base).toString();
  } catch {
    return value;
  }
}

export function isVideoMime(value) {
  const mime = String(value || '').toLowerCase();
  return mime.startsWith('video/') || mime === 'application/ogg';
}

export function collectTags(...values) {
  const tags = [];
  for (const value of values) {
    if (!value) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        let text = String(item);
        if (item && typeof item === 'object') {
          const preferred = item.title ?? item.name ?? item.label;
          text = preferred != null ? String(preferred) : Object.values(item).join(' ');
        }
        if (text.trim()) tags.push(text.trim());
      }
    } else {
      tags.push(String(value).trim());
    }
  }
  return [...new Set(tags.filter(Boolean))];
}
