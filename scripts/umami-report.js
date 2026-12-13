'use strict';
// Run privately with Node 22+ and UMAMI_API_KEY in the process environment.
// Optional filters: UMAMI_DAYS, UMAMI_SOURCE, UMAMI_CAMPAIGN, UMAMI_REGION (us/eu).
// Only aggregate counts go to stdout. Never run with real data in public CI logs.
const site = '98b1238a-4891-4ea4-b7ea-2b054f78a98d';

async function report(env = process.env, request = fetch, endAt = Date.now()) {
  const key = env.UMAMI_API_KEY?.trim();
  if (!key) throw Error('UMAMI_API_KEY is missing');
  const days = Number(env.UMAMI_DAYS || 7);
  const region = env.UMAMI_REGION || '';
  if (!Number.isInteger(days) || days < 1 || days > 90) throw Error('Invalid period (1-90 days)');
  if (!['', 'us', 'eu'].includes(region)) throw Error('Invalid Umami region');
  const base = 'https://api.umami.is/v1' + (region ? '/' + region : '') + '/websites/' + site;
  const startAt = endAt - days * 86400000;
  const filters = { startAt, endAt, timezone: 'Asia/Vladivostok', match: 'all' };
  if (env.UMAMI_SOURCE) filters.utmSource = env.UMAMI_SOURCE;
  if (env.UMAMI_CAMPAIGN) filters.utmCampaign = env.UMAMI_CAMPAIGN;

  async function visitors(event) {
    const params = new URLSearchParams(filters);
    if (event) {
      params.set('event', event);
      params.set('eventType', '2');
    }
    const response = await request(base + '/stats?' + params, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }
    });
    if (!response.ok) throw Error('Umami HTTP ' + response.status);
    const data = await response.json();
    const count = data.visitors?.value ?? data.visitors;
    if (!Number.isSafeInteger(count) || count < 0) throw Error('Invalid visitor count');
    return count;
  }

  // Distinct visitors per step, not a reconstruction of individual journeys.
  const result = { startAt, endAt };
  for (const step of ['visitors', 'enter', 'first_scene_view', 'three_scenes_viewed', 'frame_error']) {
    result[step] = await visitors(step === 'visitors' ? null : step);
  }
  return result;
}

module.exports = report;
if (require.main === module) {
  report().then(data => console.log(JSON.stringify(data, null, 2))).catch(error => {
    const message = String(error.message);
    console.error(/^(UMAMI_API_KEY is missing|Umami HTTP \d{3}|Invalid visitor count|Invalid period \(1-90 days\)|Invalid Umami region)$/.test(message)
      ? message : 'Could not retrieve Umami data');
    process.exitCode = 1;
  });
}
