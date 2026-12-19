import { constants, createWriteStream } from 'node:fs';
import { copyFile, link, mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fetchHttps } from './guard.mjs';

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.ogv', '.ogg', '.mpg', '.mpeg',
]);
const CONTAINER_BY_EXTENSION = {
  '.mp4': 'isobmff', '.m4v': 'isobmff', '.mov': 'isobmff',
  '.webm': 'ebml', '.mkv': 'ebml',
  '.avi': 'avi', '.ogv': 'ogg', '.ogg': 'ogg', '.mpg': 'mpeg', '.mpeg': 'mpeg',
};
const ISO_BMFF_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'styp']);
const MAX_FILENAME_BYTES = 180;
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;

function safeName(value, fallback) {
  const clean = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

function extensionFrom(url) {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    return VIDEO_EXTENSIONS.has(ext) ? ext : '.mp4';
  } catch {
    return '.mp4';
  }
}

function filenameFor({ provider, id, url }) {
  const extension = extensionFrom(url);
  const baseLimit = MAX_FILENAME_BYTES - extension.length;
  let base = safeName(provider, 'stock') + '-' + safeName(id, 'clip');
  if (base.length > baseLimit) base = base.slice(0, baseLimit).replace(/[._-]+$/g, '');
  return (base || 'clip') + extension;
}

/**
 * Container signatures are checked on the downloaded head before publish, so
 * a 200 response with an HTML/JSON body and a video-ish name is still refused.
 * ISO BMFF boxes live at offset 4; EBML starts at offset 0.
 */
export function detectVideoContainer(head) {
  const bytes = Buffer.isBuffer(head) ? head : Buffer.from(head || []);
  if (bytes.length >= 4
    && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'ebml';
  }
  if (bytes.length >= 8 && ISO_BMFF_BOXES.has(bytes.subarray(4, 8).toString('latin1'))) {
    return 'isobmff';
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString('latin1') === 'OggS') return 'ogg';
  if (bytes.length >= 12
    && bytes.subarray(0, 4).toString('latin1') === 'RIFF'
    && bytes.subarray(8, 12).toString('latin1') === 'AVI ') {
    return 'avi';
  }
  if (bytes.length >= 4
    && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0xba) {
    return 'mpeg';
  }
  return '';
}

async function readHead(filePath, length = 64) {
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function publish(partPath, finalPath, overwrite) {
  if (overwrite) {
    await rename(partPath, finalPath);
    return;
  }
  try {
    await link(partPath, finalPath);
  } catch (error) {
    if (error?.code === 'EEXIST') throw new Error('destination already exists: ' + finalPath);
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EOPNOTSUPP'].includes(error?.code)) throw error;
    try {
      await copyFile(partPath, finalPath, constants.COPYFILE_EXCL);
    } catch (copyError) {
      if (copyError?.code === 'EEXIST') throw new Error('destination already exists: ' + finalPath);
      throw copyError;
    }
  }
  await unlink(partPath).catch(() => {});
}

/**
 * Cloud-only downloader. Local downloads are blocked by design: the working
 * contract for this repository permits media processing only in GitHub
 * Actions. A future queue can set STOCK_ALLOW_DOWNLOAD=1 on its worker.
 */
export async function downloadMedia({
  url,
  provider = 'stock',
  id = 'clip',
  destDir,
  maxBytes = 300 * 1024 * 1024,
  fetchImpl = globalThis.fetch,
  headers = {},
  signal,
  allowLocal = false,
  verify = null,
  verifyContainer = true,
  overwrite = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (!destDir) throw new Error('destDir is required');
  if (!/^https:\/\//i.test(String(url || ''))) throw new Error('only https media URLs are allowed');
  const allowed = allowLocal
    || process.env.GITHUB_ACTIONS === 'true'
    || process.env.STOCK_ALLOW_DOWNLOAD === '1';
  if (!allowed) {
    throw new Error('media downloads are cloud-only; use GitHub Actions or set STOCK_ALLOW_DOWNLOAD=1 on a worker');
  }
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available');

  const filename = filenameFor({ provider, id, url });
  const extension = extensionFrom(url);
  const finalPath = path.resolve(destDir, filename);
  if (!overwrite) {
    const exists = await stat(finalPath).then(() => true, () => false);
    if (exists) throw new Error('destination already exists: ' + finalPath);
  }
  await mkdir(destDir, { recursive: true });
  const partPath = finalPath + '.part-' + randomBytes(6).toString('hex');
  const timeoutSignal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : null;
  const combined = signal && timeoutSignal
    ? AbortSignal.any([signal, timeoutSignal])
    : (signal || timeoutSignal);

  try {
    const response = await fetchHttps(fetchImpl, url, {
      method: 'GET',
      headers: {
        'User-Agent': 'YoursanctuaryStockResolver/1.0 (https://yoursanctuary.ru; pipeline@yoursanctuary.ru)',
        'Accept-Encoding': 'identity',
        ...headers,
      },
      signal: combined,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (!response.body) throw new Error('response has no body');
    const declared = Number(response.headers.get('content-length') || 0);
    if (maxBytes && declared > maxBytes) {
      throw new Error(`file too large: ${declared} bytes`);
    }
    let total = 0;
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        total += chunk.byteLength;
        if (maxBytes && total > maxBytes) {
          callback(new Error(`file too large: more than ${maxBytes} bytes`));
          return;
        }
        callback(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(partPath, { flags: 'wx' }));
    if (total === 0) throw new Error('downloaded file is empty');
    const encoding = String(response.headers.get('content-encoding') || '').toLowerCase();
    if (declared && (!encoding || encoding === 'identity') && total !== declared) {
      throw new Error(`truncated download: ${total} of ${declared} bytes`);
    }
    if (verifyContainer) {
      const head = await readHead(partPath);
      if (detectVideoContainer(head) !== CONTAINER_BY_EXTENSION[extension]) {
        throw new Error('download is not a known video container');
      }
    }
    if (verify) {
      await verify(partPath);
    }
    await publish(partPath, finalPath, overwrite);
    return { path: finalPath, bytes: total, contentType: response.headers.get('content-type') || '' };
  } catch (error) {
    await unlink(partPath).catch(() => {});
    throw error;
  }
}
