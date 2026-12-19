export function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');
}

export function stripHtml(value) {
  return decodeHtml(String(value ?? '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseNumber(value, fallback = 0) {
  if (value == null || value === '') return fallback;
  const number = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(number) ? number : fallback;
}

/**
 * Accepts "59:08", "00:18", "0:03:48", "347.5", "347.5 s", ISO-ish
 * "PT3M48S" and millisecond-ish numeric inputs. Returns seconds.
 */
export function parseClock(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value).trim();
  if (!text) return 0;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  if (/^\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds)$/i.test(text)) {
    return Number(text.replace(/[^0-9.]/g, ''));
  }
  const iso = /^P(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)$/i.exec(text);
  if (iso) {
    return (Number(iso[1] || 0) * 3600) + (Number(iso[2] || 0) * 60) + Number(iso[3] || 0);
  }
  if (/^\d{1,3}(?::\d{1,2}){1,2}(?:\.\d+)?$/.test(text)) {
    const parts = text.split(':').map(Number);
    if (parts.length === 2) return (parts[0] * 60) + parts[1];
    return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
  }
  return 0;
}

export function parseSizeLabel(value) {
  const text = String(value ?? '').replace(/,/g, '');
  const match = /([\d.]+)\s*(B|KB|MB|GB|TB)/i.exec(text);
  if (!match) return 0;
  const unit = match[2].toUpperCase();
  const multiplier = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  }[unit] || 1;
  return Math.round(Number(match[1]) * multiplier);
}

export function stripQuery(url) {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(url || '').split('?')[0];
  }
}

export function sourceQueryWords(query, limit = 4) {
  const stop = new Set([
    'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on',
    'over', 'the', 'through', 'to', 'under', 'with', 'cinematic', 'footage',
  ]);
  const words = String(query || '').match(/[A-Za-z0-9]+/g) || [];
  const content = words.filter((word) => !stop.has(word.toLowerCase()));
  return (content.length ? content : words).slice(0, limit);
}

export function compactQuery(query, limit = 4) {
  return sourceQueryWords(query, limit).join(' ');
}
