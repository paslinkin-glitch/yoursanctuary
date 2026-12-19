import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttp } from '../src/http.mjs';
import { parseFfprobe } from '../src/probe.mjs';

test('ffprobe parsing uses display dimensions and ignores missing duration fields', () => {
  const portrait = parseFfprobe({
    streams: [{
      codec_type: 'video',
      width: 1080,
      height: 1920,
      duration: '12.5',
      avg_frame_rate: '30/1',
      codec_name: 'h264',
    }],
    format: { duration: '12.5', format_name: 'mp4' },
  });
  assert.equal(portrait.width, 1080);
  assert.equal(portrait.height, 1920);
  assert.equal(portrait.durationSeconds, 12.5);

  const rotated = parseFfprobe({
    streams: [{
      codec_type: 'video',
      width: 1920,
      height: 1080,
      duration: 'N/A',
      side_data_list: [{ rotation: 90 }],
    }],
    format: { duration: '9.2', format_name: 'mov' },
  });
  assert.equal(rotated.rawWidth, 1920);
  assert.equal(rotated.width, 1080);
  assert.equal(rotated.height, 1920);
  assert.equal(rotated.durationSeconds, 9.2);
});

test('HTTP errors redact API keys and query strings', async () => {
  const http = createHttp({
    fetchImpl: async () => new Response('forbidden', { status: 403 }),
    retries: 0,
  });
  await assert.rejects(
    http.json('https://pixabay.example.test/api/videos/?key=SECRET-KEY&q=forest'),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.doesNotMatch(error.message, /SECRET-KEY/);
      assert.doesNotMatch(error.url, /SECRET-KEY/);
      return true;
    },
  );
});

test('HTTP client parses JSON and rejects non-https URLs', async () => {
  const http = createHttp({
    fetchImpl: async () => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'content-length': '11' },
    }),
    retries: 0,
  });
  assert.deepEqual(await http.json('https://api.example.test/v1'), { ok: true });
  await assert.rejects(http.json('http://api.example.test/v1'), /only https/);
});

test('HTTP client refuses a redirect that leaves https', async () => {
  const http = createHttp({
    fetchImpl: async () => new Response(null, {
      status: 302,
      headers: { location: 'http://internal.example.test/' },
    }),
    retries: 0,
  });
  await assert.rejects(http.json('https://api.example.test/v1'), /redirect to non-https/);
});

test('HTTP client follows an https redirect and keeps the original request', async () => {
  const seen = [];
  const http = createHttp({
    fetchImpl: async (url, init) => {
      seen.push({ url, redirect: init.redirect });
      if (seen.length === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://cdn.example.test/result.json' },
        });
      }
      return new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
    retries: 0,
  });
  assert.deepEqual(await http.json('https://api.example.test/v1'), { ok: true });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].redirect, 'manual');
  assert.equal(seen[1].url, 'https://cdn.example.test/result.json');
});

test('HTTP client bounds a streamed response with maxBytes', async () => {
  const http = createHttp({
    fetchImpl: async () => new Response('x'.repeat(100), {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    }),
    retries: 0,
    maxBytes: 10,
  });
  await assert.rejects(http.text('https://api.example.test/v1'), /response too large/);
});

test('HTTP client rejects a declared Content-Length above maxBytes', async () => {
  const http = createHttp({
    fetchImpl: async () => new Response('short', {
      status: 200,
      headers: { 'content-length': '999' },
    }),
    retries: 0,
    maxBytes: 10,
  });
  await assert.rejects(http.text('https://api.example.test/v1'), /response too large/);
});
