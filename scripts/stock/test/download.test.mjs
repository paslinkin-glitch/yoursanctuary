import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { downloadMedia } from '../src/download.mjs';

const MP4_HEAD = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
]);

function videoBody(extra = '') {
  return Buffer.concat([MP4_HEAD, Buffer.from(extra)]);
}

function videoResponse(payload, headers = {}) {
  return new Response(payload, {
    status: 200,
    headers: {
      'content-type': 'video/mp4',
      'content-length': String(payload.byteLength),
      ...headers,
    },
  });
}

async function withDir(run) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ys-stock-download-'));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('downloadMedia is cloud-only unless explicitly allowed', async () => {
  await withDir(async (dir) => {
    const backup = {
      github: process.env.GITHUB_ACTIONS,
      stock: process.env.STOCK_ALLOW_DOWNLOAD,
    };
    delete process.env.GITHUB_ACTIONS;
    delete process.env.STOCK_ALLOW_DOWNLOAD;
    try {
      await assert.rejects(
        downloadMedia({
          url: 'https://cdn.example.test/clip.mp4',
          provider: 'test',
          id: 'guard',
          destDir: dir,
        }),
        /cloud-only/,
      );
    } finally {
      if (backup.github === undefined) delete process.env.GITHUB_ACTIONS;
      else process.env.GITHUB_ACTIONS = backup.github;
      if (backup.stock === undefined) delete process.env.STOCK_ALLOW_DOWNLOAD;
      else process.env.STOCK_ALLOW_DOWNLOAD = backup.stock;
    }
  });
});

test('downloadMedia refuses non-https URLs even when local downloads are allowed', async () => {
  await withDir(async (dir) => {
    await assert.rejects(
      downloadMedia({
        url: 'http://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
      }),
      /only https/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia streams to a part file, verifies it and publishes atomically', async () => {
  await withDir(async (dir) => {
    const payload = videoBody('synthetic test bytes');
    let seenPart = '';
    const result = await downloadMedia({
      url: 'https://cdn.example.test/clip.mp4',
      provider: 'test-provider',
      id: 'clip-1',
      destDir: dir,
      allowLocal: true,
      fetchImpl: async () => videoResponse(payload),
      verify: async (partPath) => {
        seenPart = partPath;
        assert.match(partPath, /\.part-/);
      },
    });
    assert.match(seenPart, /\.part-/);
    assert.match(result.path, /test-provider-clip-1\.mp4$/);
    assert.equal(result.bytes, payload.byteLength);
    assert.equal(result.contentType, 'video/mp4');
    assert.deepEqual(await readFile(result.path), payload);
  });
});

test('downloadMedia rejects a body that is not a video container even with a video MIME type', async () => {
  await withDir(async (dir) => {
    const payload = Buffer.from('<html><body>not a video; ftyp appears only in text</body></html>');
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => videoResponse(payload),
      }),
      /not a known video container/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia rejects a container that does not match the file extension', async () => {
  await withDir(async (dir) => {
    const webmHead = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]);
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => videoResponse(webmHead),
      }),
      /not a known video container/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia rejects an empty body', async () => {
  await withDir(async (dir) => {
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => videoResponse(Buffer.alloc(0)),
      }),
      /empty/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia rejects an oversized Content-Length before writing', async () => {
  await withDir(async (dir) => {
    const payload = videoBody('x'.repeat(100));
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        maxBytes: 10,
        fetchImpl: async () => videoResponse(payload),
      }),
      /too large/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia accepts the exact size ceiling and rejects one byte over it', async () => {
  await withDir(async (dir) => {
    const payload = videoBody('boundary');
    const accepted = await downloadMedia({
      url: 'https://cdn.example.test/clip.mp4',
      provider: 'test',
      id: 'exact',
      destDir: dir,
      allowLocal: true,
      maxBytes: payload.byteLength,
      fetchImpl: async () => videoResponse(payload),
    });
    assert.equal(accepted.bytes, payload.byteLength);
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        provider: 'test',
        id: 'over-by-one',
        destDir: dir,
        allowLocal: true,
        maxBytes: payload.byteLength - 1,
        fetchImpl: async () => videoResponse(payload),
      }),
      /too large/,
    );
    assert.deepEqual((await readdir(dir)).sort(), ['test-exact.mp4']);
  });
});

test('downloadMedia stops a streamed body that crosses the size ceiling and removes the part file', async () => {
  await withDir(async (dir) => {
    const payload = videoBody('x'.repeat(100));
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        maxBytes: 10,
        fetchImpl: async () => new Response(payload, {
          status: 200,
          headers: { 'content-type': 'video/mp4' },
        }),
      }),
      /more than 10 bytes/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia detects a body shorter than its declared length', async () => {
  await withDir(async (dir) => {
    const payload = videoBody('truncated');
    const response = videoResponse(payload, { 'content-length': String(payload.byteLength + 50) });
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => response,
      }),
      /truncated download/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia removes the part file when the verifier fails', async () => {
  await withDir(async (dir) => {
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => videoResponse(videoBody()),
        verify: async () => {
          throw new Error('ffprobe rejected this clip');
        },
      }),
      /ffprobe rejected/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia removes the part file when the network request fails', async () => {
  await withDir(async (dir) => {
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => {
          throw new Error('connection reset');
        },
      }),
      /connection reset/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia refuses an existing destination unless overwrite is requested', async () => {
  await withDir(async (dir) => {
    const first = videoBody('first');
    const second = videoBody('second');
    let fetches = 0;
    const call = (payload, overwrite) => downloadMedia({
      url: 'https://cdn.example.test/clip.mp4',
      provider: 'test',
      id: 'same-name',
      destDir: dir,
      allowLocal: true,
      overwrite,
      fetchImpl: async () => {
        fetches += 1;
        return videoResponse(payload);
      },
    });
    const saved = await call(first, false);
    await assert.rejects(call(second, false), /destination already exists/);
    assert.equal(fetches, 1, 'a refused overwrite must not download again');
    assert.deepEqual(await readFile(saved.path), first);
    const replaced = await call(second, true);
    assert.equal(fetches, 2);
    assert.deepEqual(await readFile(replaced.path), second);
    assert.deepEqual(await readdir(dir), ['test-same-name.mp4']);
  });
});

test('two concurrent downloads of the same destination cannot overwrite each other', async () => {
  await withDir(async (dir) => {
    let started = 0;
    let openGate;
    const gate = new Promise((resolve) => { openGate = resolve; });
    const fetchImpl = async () => {
      started += 1;
      if (started === 2) openGate();
      await gate;
      return videoResponse(videoBody('concurrent'));
    };
    const call = () => downloadMedia({
      url: 'https://cdn.example.test/clip.mp4',
      provider: 'test',
      id: 'race',
      destDir: dir,
      allowLocal: true,
      fetchImpl,
    });
    const results = await Promise.allSettled([call(), call()]);
    const fulfilled = results.filter((item) => item.status === 'fulfilled');
    const rejected = results.filter((item) => item.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.match(rejected[0].reason.message, /destination already exists/);
    assert.deepEqual(await readdir(dir), ['test-race.mp4']);
    assert.deepEqual(await readFile(path.join(dir, 'test-race.mp4')), videoBody('concurrent'));
  });
});

test('downloadMedia keeps traversal, Cyrillic, emoji and very long ids inside the destination', async () => {
  await withDir(async (dir) => {
    const cases = [
      '../../etc/passwd',
      'Лес 🌲 clip',
      'x'.repeat(500),
    ];
    for (const id of cases) {
      const result = await downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        provider: 'test',
        id,
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => videoResponse(videoBody()),
      });
      assert.equal(path.dirname(result.path), path.resolve(dir));
      const name = path.basename(result.path);
      assert.match(name, /^[\w.-]+\.mp4$/);
      assert.ok(Buffer.byteLength(name) <= 180, `too long: ${name.length}`);
    }
    assert.equal((await readdir(dir)).length, cases.length);
  });
});

test('downloadMedia refuses a redirect to a non-https URL and removes the part file', async () => {
  await withDir(async (dir) => {
    await assert.rejects(
      downloadMedia({
        url: 'https://cdn.example.test/clip.mp4',
        destDir: dir,
        allowLocal: true,
        fetchImpl: async () => new Response(null, {
          status: 302,
          headers: { location: 'http://internal.example.test/secret.mp4' },
        }),
      }),
      /redirect to non-https/,
    );
    assert.deepEqual(await readdir(dir), []);
  });
});

test('downloadMedia follows a redirect only when the next hop is https', async () => {
  await withDir(async (dir) => {
    const calls = [];
    const result = await downloadMedia({
      url: 'https://cdn.example.test/clip.mp4',
      provider: 'test',
      id: 'redirected',
      destDir: dir,
      allowLocal: true,
      fetchImpl: async (url, init) => {
        calls.push({ url, redirect: init.redirect });
        if (calls.length === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://media.example.test/clip.mp4' },
          });
        }
        return videoResponse(videoBody());
      },
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].redirect, 'manual');
    assert.equal(calls[1].url, 'https://media.example.test/clip.mp4');
    assert.deepEqual(await readFile(result.path), videoBody());
  });
});
