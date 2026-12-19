import { evaluateCandidate, normalizeFilters } from './filters.mjs';
import { createHttp } from './http.mjs';
import { ffprobeRemote } from './probe.mjs';
import { SOURCE_BY_ID, requestedSources, skipReason } from './registry.mjs';
import { reportRow } from './report.mjs';

function safeError(error) {
  return String(error?.message || error || 'unknown error')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .slice(0, 400);
}

function unknownSource(id) {
  return {
    id,
    name: id,
    status: 'skipped',
    reason: 'unknown_source',
    found: 0,
    accepted: 0,
    rejected: 0,
    durationMs: 0,
    error: '',
  };
}

/**
 * Search and evaluate every requested source independently.
 * A failing provider is reported as an error; it never prevents the next
 * provider from running and never aborts the whole search.
 */
export async function searchStock({
  query,
  sourceIds = [],
  sources: sourceOverride = null,
  filters = {},
  limit = 6,
  env = process.env,
  http = null,
  probe = ffprobeRemote,
  maxSeconds = 90,
  warn = () => {},
  now = () => new Date(),
} = {}) {
  const text = String(query || '').trim();
  if (!text) throw new Error('query is required');

  const activeFilters = normalizeFilters(filters);
  const requested = sourceOverride || requestedSources(sourceIds);
  const unknown = sourceOverride
    ? []
    : [...new Set(sourceIds)]
      .map(String)
      .filter((id) => id && !SOURCE_BY_ID.has(id))
      .map(unknownSource);
  const perSourceLimit = Math.max(1, Math.min(50, Number(limit) || 6));
  const requestedSeconds = Number(maxSeconds);
  const maxMs = Math.max(
    1,
    Number.isFinite(requestedSeconds) && requestedSeconds > 0 ? requestedSeconds * 1000 : 90000,
  );
  const started = Date.now();
  const requestHttp = http || createHttp({
    signal: AbortSignal.timeout(maxMs),
    timeoutMs: Math.min(15000, maxMs),
  });
  const startedAt = now();
  const providerStatuses = [...unknown];
  const accepted = [];
  const rejected = [];

  for (const source of requested) {
    const skipped = skipReason(source, env);
    if (skipped) {
      providerStatuses.push({
        id: source.id,
        name: source.name,
        status: 'skipped',
        reason: skipped,
        found: 0,
        accepted: 0,
        rejected: 0,
        durationMs: 0,
        error: '',
      });
      continue;
    }

    const remaining = maxMs - (Date.now() - started);
    if (remaining <= 0) {
      providerStatuses.push({
        id: source.id,
        name: source.name,
        status: 'skipped',
        reason: 'run_budget_exhausted',
        found: 0,
        accepted: 0,
        rejected: 0,
        durationMs: 0,
        error: '',
      });
      continue;
    }

    const sourceStarted = Date.now();
    try {
      const found = await source.provider.search({
        source,
        query: text,
        limit: perSourceLimit,
        http: requestHttp,
        env,
        filters: activeFilters,
        warn,
      });
      if (!Array.isArray(found)) {
        throw new Error('provider did not return an array');
      }

      let sourceAccepted = 0;
      let sourceRejected = 0;
      for (const candidate of found) {
        let decision = evaluateCandidate(candidate, activeFilters);
        const extra = {};
        if (
          probe
          && candidate.needsProbe
          && candidate.directUrl
          && (decision.reason === 'dimensions_unknown' || decision.reason === 'duration_unknown')
        ) {
          try {
            const facts = await probe(candidate.directUrl);
            if (facts.width) candidate.width = facts.width;
            if (facts.height) candidate.height = facts.height;
            if (facts.durationSeconds) candidate.durationSeconds = facts.durationSeconds;
            decision = evaluateCandidate(candidate, activeFilters);
            extra.probed = true;
          } catch (error) {
            extra.probeError = safeError(error);
          }
        }
        const row = reportRow(candidate, decision, source, extra);
        if (row.accepted) {
          accepted.push(row);
          sourceAccepted += 1;
        } else {
          rejected.push(row);
          sourceRejected += 1;
        }
      }

      providerStatuses.push({
        id: source.id,
        name: source.name,
        status: 'ok',
        reason: '',
        found: found.length,
        accepted: sourceAccepted,
        rejected: sourceRejected,
        durationMs: Date.now() - sourceStarted,
        error: '',
      });
    } catch (error) {
      const message = safeError(error);
      warn(`${source.id}: ${message}`);
      providerStatuses.push({
        id: source.id,
        name: source.name,
        status: 'error',
        reason: 'provider_error',
        found: 0,
        accepted: 0,
        rejected: 0,
        durationMs: Date.now() - sourceStarted,
        error: message,
      });
    }
  }

  const priority = new Map([...SOURCE_BY_ID.values()].map((source) => [source.id, source.priority]));
  accepted.sort((a, b) => {
    return (b.score - a.score)
      || ((priority.get(a.provider) || 999) - (priority.get(b.provider) || 999))
      || a.title.localeCompare(b.title);
  });

  return {
    schemaVersion: 1,
    generatedAt: startedAt instanceof Date ? startedAt.toISOString() : String(startedAt),
    finishedAt: new Date().toISOString(),
    query: text,
    limit: perSourceLimit,
    maxSeconds: maxMs / 1000,
    elapsedMs: Date.now() - started,
    filters: activeFilters,
    providers: providerStatuses,
    accepted,
    rejected,
    stats: {
      providers: providerStatuses.length,
      ok: providerStatuses.filter((item) => item.status === 'ok').length,
      errors: providerStatuses.filter((item) => item.status === 'error').length,
      skipped: providerStatuses.filter((item) => item.status === 'skipped').length,
      found: providerStatuses.reduce((total, item) => total + item.found, 0),
      accepted: accepted.length,
      rejected: rejected.length,
    },
  };
}
