import { readFile } from 'node:fs/promises';

const FIXTURES = new URL('./fixtures/', import.meta.url);

export async function fixture(name) {
  return JSON.parse(await readFile(new URL(name, FIXTURES), 'utf8'));
}

export async function fixtureText(name) {
  return readFile(new URL(name, FIXTURES), 'utf8');
}

export function createFakeHttp(handlers = {}) {
  const calls = [];
  return {
    calls,
    async json(url, options = {}) {
      calls.push({ kind: 'json', url, options });
      if (!handlers.json) throw new Error(`unexpected json request: ${url}`);
      return handlers.json(url, options);
    },
    async text(url, options = {}) {
      calls.push({ kind: 'text', url, options });
      if (!handlers.text) throw new Error(`unexpected text request: ${url}`);
      return handlers.text(url, options);
    },
    async head(url, options = {}) {
      calls.push({ kind: 'head', url, options });
      if (!handlers.head) return { status: 200, url, type: 'video/mp4', length: 0, headers: {} };
      return handlers.head(url, options);
    },
  };
}

export function fakeSource(id, search, overrides = {}) {
  return {
    id,
    name: id,
    mode: 'auto',
    enabled: true,
    requiresEnv: [],
    provider: { search },
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    ...overrides,
  };
}
