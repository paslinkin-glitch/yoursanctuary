const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export function parseHttpsUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('invalid URL');
  }
  if (parsed.protocol !== 'https:') throw new Error('only https URLs are allowed');
  return parsed;
}

/**
 * fetch() with manual redirect handling so a public https source cannot bounce
 * a cloud worker towards http or a non-https endpoint.
 */
export async function fetchHttps(fetchImpl, url, init = {}, { maxRedirects = 5 } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available');
  let current = parseHttpsUrl(url);
  for (let hop = 0; ; hop += 1) {
    const response = await fetchImpl(current.toString(), { ...init, redirect: 'manual' });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get('location');
    try {
      await response.body?.cancel();
    } catch {
      // The redirect body is irrelevant; its cancellation must not hide the hop.
    }
    if (!location) throw new Error('redirect without Location header');
    if (hop >= maxRedirects) throw new Error('too many redirects');
    const next = new URL(location, current);
    if (next.protocol !== 'https:') throw new Error('redirect to non-https URL is not allowed');
    current = next;
  }
}
