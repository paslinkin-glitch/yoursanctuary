import { fetchHttps } from './guard.mjs';

const DEFAULT_USER_AGENT = 'YoursanctuaryStockResolver/1.0 (https://yoursanctuary.ru; pipeline@yoursanctuary.ru)';

export class HttpError extends Error {
  constructor(message, { status = 0, url = '' } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

function safeUrl(value) {
  try {
    const parsed = new URL(value);
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(value || '').split('?')[0];
  }
}

function isRetryable(error) {
  if (error?.name === 'AbortError') return false;
  if (error instanceof HttpError) {
    return [408, 425, 429, 500, 502, 503, 504].includes(error.status);
  }
  return true;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new Error('aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readTextLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) {
    throw new Error(`response too large: ${declared} bytes`);
  }
  if (!response.body) return response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let output = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`response too large: more than ${maxBytes} bytes`);
    }
    output += decoder.decode(value, { stream: true });
  }
  output += decoder.decode();
  return output;
}

/**
 * Small fetch wrapper with timeouts, bounded response sizes and secret-safe
 * error URLs. Search only: media downloads are handled by download.mjs.
 */
export function createHttp({
  fetchImpl = globalThis.fetch,
  userAgent = DEFAULT_USER_AGENT,
  timeoutMs = 15000,
  retries = 1,
  signal,
  maxBytes = 4 * 1024 * 1024,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('fetch is not available in this Node runtime');
  }

  async function request(url, {
    method = 'GET',
    headers = {},
    body,
    timeoutMs: requestTimeout = timeoutMs,
    retries: requestRetries = retries,
    maxBytes: requestMaxBytes = maxBytes,
  } = {}) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`invalid URL: ${safeUrl(url)}`);
    }
    if (parsed.protocol !== 'https:') {
      throw new Error(`only https URLs are allowed: ${safeUrl(url)}`);
    }

    let lastError;
    for (let attempt = 0; attempt <= requestRetries; attempt += 1) {
      const timeoutSignal = AbortSignal.timeout(requestTimeout);
      const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
      try {
        const response = await fetchHttps(fetchImpl, parsed.toString(), {
          method,
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json,text/html;q=0.9,text/plain;q=0.8,*/*;q=0.7',
            ...headers,
          },
          body,
          signal: combined,
        });
        if (!response.ok) {
          const error = new HttpError(
            `HTTP ${response.status} for ${safeUrl(parsed.toString())}`,
            { status: response.status, url: safeUrl(parsed.toString()) },
          );
          try {
            await response.body?.cancel();
          } catch {
            // Ignore a body that is already closed; the status is what matters.
          }
          const retryAfter = Number(response.headers.get('retry-after') || 0);
          const retryAfterMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 0;
          if (attempt < requestRetries && isRetryable(error)) {
            await sleep(Math.min(Math.max(retryAfterMs, 800), 2500), signal);
            continue;
          }
          throw error;
        }
        return { response, signal: combined };
      } catch (error) {
        lastError = error;
        if (error instanceof HttpError) throw error;
        if (attempt < requestRetries && isRetryable(error)) {
          await sleep(700 * (attempt + 1), signal);
          continue;
        }
        throw error;
      }
    }
    throw lastError;
  }

  return {
    async json(url, options = {}) {
      const { response } = await request(url, options);
      const text = await readTextLimited(response, options.maxBytes ?? maxBytes);
      try {
        return JSON.parse(text);
      } catch {
        throw new Error(`invalid JSON from ${safeUrl(url)}`);
      }
    },

    async text(url, options = {}) {
      const { response } = await request(url, options);
      return readTextLimited(response, options.maxBytes ?? maxBytes);
    },

    async head(url, options = {}) {
      const { response } = await request(url, { ...options, method: 'HEAD' });
      return {
        status: response.status,
        url: safeUrl(response.url || url),
        type: response.headers.get('content-type') || '',
        length: Number(response.headers.get('content-length') || 0),
        headers: Object.fromEntries(response.headers.entries()),
      };
    },
  };
}
