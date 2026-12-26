/**
 * NYAHR Hub — Asynchronous Non-Blocking Catalog Client
 *
 * Fetches one or more remote `catalog.json` feeds without blocking Foundry startup,
 * caches normalized results in `localStorage` (or injected storage), and degrades
 * cleanly when offline or unreachable.
 */

import {
  DEFAULT_CATALOG_SOURCES,
  MODULE_ID
} from "../constants.js";
import {
  buildCatalogComparison,
  mergeCatalogSources,
  normalizeCatalogPayload
} from "../engine/index.js";

export const CATALOG_CACHE_STORAGE_KEY = `${MODULE_ID}.catalogCache.v1`;
const DEFAULT_TIMEOUT_MS = 8000;

function resolveDefaultStorage() {
  try {
    if (typeof globalThis.localStorage !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    /* blocked storage access */
  }
  return null;
}

function isValidCatalogUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^(https?:\/\/|\.{0,2}\/)/i.test(trimmed);
}

function enrichComparisonEntry(item) {
  return {
    ...item,
    installedVersion: item.localVersion ?? null,
    manifestUrl: item.manifest || "",
    repoUrl: item.repository || item.url || ""
  };
}

async function fetchJsonWithTimeout(fetchFn, url, timeoutMs) {
  const hasAbort = typeof globalThis.AbortController === "function";
  const controller = hasAbort ? new globalThis.AbortController() : null;
  let timerId = null;

  try {
    const fetchPromise = fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-cache",
      ...(controller ? { signal: controller.signal } : {})
    });

    const response =
      timeoutMs > 0
        ? await Promise.race([
            fetchPromise,
            new Promise((_, reject) => {
              timerId = setTimeout(() => {
                try {
                  controller?.abort();
                } catch {
                  /* ignore abort errors */
                }
                reject(new Error(`Catalog request timed out after ${timeoutMs}ms`));
              }, timeoutMs);
            })
          ])
        : await fetchPromise;

    if (!response || response.ok === false) {
      const status = response?.status ?? "unknown";
      throw new Error(`HTTP ${status} fetching ${url}`);
    }

    if (typeof response.json === "function") {
      return await response.json();
    }
    if (typeof response.text === "function") {
      return JSON.parse(await response.text());
    }
    throw new Error("Unsupported fetch response payload.");
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export class CatalogClient {
  constructor({
    fetchImpl = null,
    storage = undefined,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    cacheKey = CATALOG_CACHE_STORAGE_KEY,
    getSources = null,
    getInstalledModules = null,
    now = () => Date.now()
  } = {}) {
    this._fetchImpl = fetchImpl;
    this._storage = storage === undefined ? resolveDefaultStorage() : storage;
    this._timeoutMs = timeoutMs;
    this._cacheKey = cacheKey;
    this._getSources = getSources;
    this._getInstalledModules = getInstalledModules;
    this._now = now;

    this._rawEntries = [];
    this._comparison = [];
    this._summary = {
      total: 0,
      updatesAvailable: 0,
      upToDate: 0,
      ahead: 0,
      notInstalled: 0,
      localOnly: 0
    };
    this._sources = [];
    this._lastFetchedAt = null;
    this._fromCache = false;
    this._offline = false;
    this._loading = false;
    this._errors = [];
    this._cacheHitCount = 0;
    this._fetchCount = 0;
    this._listeners = new Set();
  }

  _resolveFetch() {
    if (typeof this._fetchImpl === "function") return this._fetchImpl;
    if (typeof globalThis.fetch === "function") return globalThis.fetch.bind(globalThis);
    return null;
  }

  _resolveSources(explicitSources) {
    const raw =
      Array.isArray(explicitSources)
        ? explicitSources
        : typeof this._getSources === "function"
          ? this._getSources()
          : DEFAULT_CATALOG_SOURCES;

    if (!Array.isArray(raw)) return [];
    return raw
      .filter((s) => s && typeof s === "object" && typeof s.url === "string" && s.url.trim())
      .map((s, idx) => ({
        id: String(s.id || `source-${idx + 1}`).trim(),
        name: String(s.name || s.label || s.id || s.url).trim(),
        label: String(s.label || s.name || s.id || s.url).trim(),
        url: s.url.trim(),
        enabled: s.enabled !== false,
        priority: Number.isFinite(Number(s.priority)) ? Number(s.priority) : (idx + 1) * 10,
        builtin: Boolean(s.builtin)
      }));
  }

  _resolveInstalledModules(explicitInstalled) {
    if (Array.isArray(explicitInstalled)) return explicitInstalled;
    if (typeof this._getInstalledModules === "function") {
      const result = this._getInstalledModules();
      return Array.isArray(result) ? result : [];
    }
    return [];
  }

  _emit() {
    const state = this.getState();
    for (const listener of this._listeners) {
      try {
        listener(state);
      } catch (err) {
        console.warn(`[${MODULE_ID}] Catalog listener error`, err);
      }
    }
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _readStorage() {
    if (!this._storage || typeof this._storage.getItem !== "function") return null;
    try {
      const raw = this._storage.getItem(this._cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.entries)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  _writeStorage(payload) {
    if (!this._storage || typeof this._storage.setItem !== "function") return false;
    try {
      this._storage.setItem(this._cacheKey, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  clearCache() {
    if (this._storage && typeof this._storage.removeItem === "function") {
      try {
        this._storage.removeItem(this._cacheKey);
      } catch {
        /* ignore */
      }
    }
    this._rawEntries = [];
    this._comparison = [];
    this._summary = {
      total: 0,
      updatesAvailable: 0,
      upToDate: 0,
      ahead: 0,
      notInstalled: 0,
      localOnly: 0
    };
    this._fromCache = false;
    this._lastFetchedAt = null;
    this._emit();
  }

  _computeComparison(installedModules, rawEntries) {
    const res = buildCatalogComparison(installedModules, rawEntries);
    const entries = Array.isArray(res?.entries) ? res.entries.map(enrichComparisonEntry) : [];
    const summary = res?.summary || {
      total: entries.length,
      updatesAvailable: 0,
      upToDate: 0,
      ahead: 0,
      notInstalled: 0,
      localOnly: 0
    };
    this._comparison = entries;
    this._summary = summary;
  }

  /**
   * Synchronously hydrate cached catalog entries from storage without touching network.
   */
  loadFromCache(installedModules = null) {
    const cached = this._readStorage();
    const installed = this._resolveInstalledModules(installedModules);

    if (cached && Array.isArray(cached.entries)) {
      this._rawEntries = cached.entries;
      this._lastFetchedAt = cached.savedAt || null;
      this._fromCache = true;
      this._cacheHitCount++;
    }

    this._computeComparison(installed, this._rawEntries);
    return this.getState();
  }

  recomputeComparison(installedModules = null) {
    const installed = this._resolveInstalledModules(installedModules);
    this._computeComparison(installed, this._rawEntries);
    return this.getState();
  }

  /**
   * Asynchronously fetch configured catalog feeds with timeout and offline fallback.
   * Never throws on network or payload errors.
   */
  async refresh({ sources = null, installedModules = null } = {}) {
    const resolvedSources = this._resolveSources(sources);
    const enabledSources = resolvedSources.filter((s) => s.enabled && isValidCatalogUrl(s.url));
    const installed = this._resolveInstalledModules(installedModules);

    this._sources = resolvedSources;
    this._loading = true;
    this._errors = [];
    this._emit();

    const fetchFn = this._resolveFetch();
    const browserOffline =
      typeof this._fetchImpl !== "function" &&
      typeof globalThis.navigator !== "undefined" &&
      globalThis.navigator?.onLine === false;

    if (!fetchFn || browserOffline || enabledSources.length === 0) {
      const reason =
        enabledSources.length === 0
          ? "No enabled catalog sources configured."
          : browserOffline
            ? "Browser reports offline network status."
            : "Fetch API unavailable in current runtime.";

      this._loading = false;
      this._offline = enabledSources.length > 0;
      if (enabledSources.length > 0) {
        this._errors = [{ sourceId: "network", url: "", message: reason }];
      }

      if (this._rawEntries.length === 0) {
        this.loadFromCache(installed);
      } else {
        this._fromCache = true;
        this._computeComparison(installed, this._rawEntries);
      }

      this._emit();
      return this.getState();
    }

    this._fetchCount++;

    const settled = await Promise.allSettled(
      enabledSources.map(async (source) => {
        const raw = await fetchJsonWithTimeout(fetchFn, source.url, this._timeoutMs);
        const normalized = normalizeCatalogPayload(raw, source);
        if (!normalized.ok) {
          throw new Error(normalized.errors.join("; ") || "Invalid catalog payload.");
        }
        return normalized;
      })
    );

    const successfulPayloads = [];
    const errors = [];

    for (let i = 0; i < settled.length; i++) {
      const item = settled[i];
      const source = enabledSources[i];
      if (item.status === "fulfilled") {
        successfulPayloads.push(item.value);
      } else {
        const err = item.reason;
        errors.push({
          sourceId: source.id,
          url: source.url,
          message: err instanceof Error ? err.message : String(err)
        });
      }
    }

    this._loading = false;
    this._errors = errors;

    if (successfulPayloads.length > 0) {
      const merged = mergeCatalogSources(successfulPayloads);
      const mergedEntries = Array.isArray(merged?.modules) ? merged.modules : [];
      const fetchedAt = new Date(this._now()).toISOString();

      this._rawEntries = mergedEntries;
      this._lastFetchedAt = fetchedAt;
      this._fromCache = false;
      this._offline = false;

      this._writeStorage({
        schemaVersion: 1,
        savedAt: fetchedAt,
        sources: enabledSources.map((s) => ({ id: s.id, url: s.url })),
        entries: mergedEntries
      });
    } else {
      // Every remote source failed -> gracefully degrade to local cache
      this._offline = true;
      if (this._rawEntries.length === 0) {
        const cached = this._readStorage();
        if (cached && Array.isArray(cached.entries)) {
          this._rawEntries = cached.entries;
          this._lastFetchedAt = cached.savedAt || null;
          this._fromCache = true;
          this._cacheHitCount++;
        } else {
          this._fromCache = false;
        }
      } else {
        this._fromCache = true;
      }
    }

    this._computeComparison(installed, this._rawEntries);
    this._emit();
    return this.getState();
  }

  getCacheStats() {
    return {
      cachedEntries: this._rawEntries.length,
      lastFetchedAt: this._lastFetchedAt,
      fromCache: this._fromCache,
      offline: this._offline,
      cacheHitCount: this._cacheHitCount,
      fetchCount: this._fetchCount,
      errorCount: this._errors.length
    };
  }

  getState() {
    return {
      entries: this._comparison.map((item) => ({ ...item })),
      comparison: this._comparison.map((item) => ({ ...item })),
      rawEntries: this._rawEntries.map((entry) => ({ ...entry })),
      sources: this._sources.map((s) => ({ ...s })),
      lastFetchedAt: this._lastFetchedAt,
      lastUpdated: this._lastFetchedAt,
      fromCache: this._fromCache,
      offline: this._offline,
      loading: this._loading,
      error: this._errors.length > 0 ? this._errors.map((e) => e.message).join("; ") : "",
      errors: this._errors.map((e) => ({ ...e })),
      summary: { ...this._summary },
      stats: { ...this._summary }
    };
  }
}

export function createCatalogClient(options) {
  return new CatalogClient(options);
}
