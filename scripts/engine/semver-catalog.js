/**
 * SemVer 2.0.0 comparator, multi-source catalog normalizer/merger, and
 * installed-vs-remote version radar.
 *
 * Pure ESM: zero Foundry or DOM dependencies.
 */

import { CATEGORY_MAP, DEFAULT_CATEGORY_ID } from "../constants.js";
import { inferCategory } from "./discovery-engine.js";

const SEMVER_REGEX =
  /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;

const NUMERIC_ID_REGEX = /^\d+$/;

const STATUS_SORT_ORDER = Object.freeze({
  "update-available": 10,
  "not-installed": 20,
  "up-to-date": 30,
  "ahead": 40,
  "local-only": 50
});

/**
 * Parse a SemVer or Foundry compatibility version string (e.g. "1.2.3", "v1.4.0-rc.1", "14.370").
 * @param {string | number | null | undefined} input
 * @returns {{ major: number, minor: number, patch: number, prerelease: Array<string | number>, build: string[], raw: string, normalized: string } | null}
 */
export function parseSemver(input) {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  const match = SEMVER_REGEX.exec(raw);
  if (!match) return null;

  const major = Number.parseInt(match[1], 10);
  const minor = match[2] !== undefined ? Number.parseInt(match[2], 10) : 0;
  const patch = match[3] !== undefined ? Number.parseInt(match[3], 10) : 0;

  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }

  const prerelease = match[4]
    ? match[4]
        .split(".")
        .filter((part) => part.length > 0)
        .map((part) => (NUMERIC_ID_REGEX.test(part) ? Number.parseInt(part, 10) : part))
    : [];

  const build = match[5] ? match[5].split(".").filter((part) => part.length > 0) : [];

  const base = `${major}.${minor}.${patch}`;
  const preSuffix = prerelease.length > 0 ? `-${prerelease.join(".")}` : "";
  const buildSuffix = build.length > 0 ? `+${build.join(".")}` : "";

  return {
    major,
    minor,
    patch,
    prerelease,
    build,
    raw,
    normalized: `${base}${preSuffix}${buildSuffix}`
  };
}

/**
 * Compare two SemVer strings according to SemVer 2.0.0 precedence rules.
 * Returns -1 if a < b, 0 if a == b, 1 if a > b.
 * Build metadata is ignored for precedence.
 * @param {string | number | null | undefined} a
 * @param {string | number | null | undefined} b
 * @returns {-1 | 0 | 1}
 */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const preA = pa.prerelease;
  const preB = pb.prerelease;

  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1;
  if (preB.length === 0) return -1;

  const maxLen = Math.max(preA.length, preB.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i >= preA.length) return -1;
    if (i >= preB.length) return 1;

    const idA = preA[i];
    const idB = preB[i];
    if (idA === idB) continue;

    const numA = typeof idA === "number";
    const numB = typeof idB === "number";

    if (numA && numB) return idA > idB ? 1 : -1;
    if (numA && !numB) return -1;
    if (!numA && numB) return 1;
    return idA > idB ? 1 : -1;
  }

  return 0;
}

/**
 * Determine whether remoteVersion is strictly newer than localVersion.
 * Returns false if either version string is invalid.
 * @param {string | number | null | undefined} localVersion
 * @param {string | number | null | undefined} remoteVersion
 * @returns {boolean}
 */
export function isUpdateAvailable(localVersion, remoteVersion) {
  const local = parseSemver(localVersion);
  const remote = parseSemver(remoteVersion);
  if (!local || !remote) return false;
  return compareSemver(remoteVersion, localVersion) > 0;
}

/**
 * Convert Map/Collection/Array/Object into an array of module entries.
 * @param {any} input
 * @returns {any[]}
 */
function toModuleArray(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  if (input instanceof Map || input instanceof Set) return Array.from(input.values());
  if (typeof input.values === "function") {
    try {
      return Array.from(input.values());
    } catch {
      return [];
    }
  }
  if (typeof input === "object") return Object.values(input);
  return [];
}

/**
 * Normalize a single remote catalog payload (object or JSON string) into a canonical structure.
 * @param {string | Record<string, any> | Array<any>} payload
 * @param {{ id?: string, name?: string, url?: string, priority?: number }} [sourceMeta]
 * @returns {{ ok: boolean, schemaVersion: number, generatedAt: string, organization: string, source: object, modules: Array<object>, errors: string[] }}
 */
export function normalizeCatalogPayload(payload, sourceMeta = {}) {
  const source = {
    id: typeof sourceMeta.id === "string" && sourceMeta.id.trim() ? sourceMeta.id.trim() : "default",
    name: typeof sourceMeta.name === "string" && sourceMeta.name.trim() ? sourceMeta.name.trim() : "Catalog Source",
    url: typeof sourceMeta.url === "string" ? sourceMeta.url.trim() : "",
    priority: Number.isFinite(sourceMeta.priority) ? Number(sourceMeta.priority) : 100
  };

  const errors = [];
  let parsed = payload;

  if (typeof payload === "string") {
    try {
      parsed = JSON.parse(payload);
    } catch (err) {
      return {
        ok: false,
        schemaVersion: 1,
        generatedAt: "",
        organization: "",
        source,
        modules: [],
        errors: [`Invalid JSON catalog payload: ${err.message}`]
      };
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      ok: false,
      schemaVersion: 1,
      generatedAt: "",
      organization: "",
      source,
      modules: [],
      errors: ["Catalog payload must be an object or array."]
    };
  }

  const rawModules = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.modules)
      ? parsed.modules
      : Array.isArray(parsed.entries)
        ? parsed.entries
        : null;

  if (!rawModules) {
    return {
      ok: false,
      schemaVersion: Number(parsed.schemaVersion) || 1,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      organization: typeof parsed.organization === "string" ? parsed.organization : "",
      source,
      modules: [],
      errors: ["Catalog payload is missing a valid 'modules' array."]
    };
  }

  const modules = [];
  const seenIds = new Set();

  for (let i = 0; i < rawModules.length; i += 1) {
    const raw = rawModules[i];
    if (!raw || typeof raw !== "object") {
      errors.push(`Skipped non-object catalog entry at index ${i}.`);
      continue;
    }

    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!id) {
      errors.push(`Skipped catalog entry at index ${i} with missing 'id'.`);
      continue;
    }

    const parsedVer = parseSemver(raw.version);
    if (!parsedVer) {
      errors.push(`Skipped catalog entry '${id}' with invalid version '${raw.version ?? ""}'.`);
      continue;
    }

    if (seenIds.has(id)) {
      errors.push(`Duplicate catalog entry '${id}' in source '${source.id}' ignored.`);
      continue;
    }
    seenIds.add(id);

    const category =
      typeof raw.category === "string" && CATEGORY_MAP[raw.category]
        ? raw.category
        : inferCategory(raw);
    const categoryMeta = CATEGORY_MAP[category] || CATEGORY_MAP[DEFAULT_CATEGORY_ID];

    modules.push({
      id,
      title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : id,
      shortName: typeof raw.shortName === "string" && raw.shortName.trim() ? raw.shortName.trim() : raw.title || id,
      version: parsedVer.normalized,
      description: typeof raw.description === "string" ? raw.description.trim() : "",
      category,
      icon: typeof raw.icon === "string" && raw.icon.trim() ? raw.icon.trim() : categoryMeta.icon,
      accent: typeof raw.accent === "string" && raw.accent.trim() ? raw.accent.trim() : categoryMeta.accent,
      edition: typeof raw.edition === "string" && raw.edition.trim() ? raw.edition.trim() : "public",
      compatibility: raw.compatibility && typeof raw.compatibility === "object"
        ? {
            minimum: raw.compatibility.minimum ? String(raw.compatibility.minimum) : "",
            verified: raw.compatibility.verified ? String(raw.compatibility.verified) : "",
            maximum: raw.compatibility.maximum ? String(raw.compatibility.maximum) : ""
          }
        : null,
      manifest: typeof raw.manifest === "string" ? raw.manifest.trim() : "",
      download: typeof raw.download === "string" ? raw.download.trim() : "",
      repository:
        typeof raw.repository === "string" && raw.repository.trim()
          ? raw.repository.trim()
          : typeof raw.repoUrl === "string" && raw.repoUrl.trim()
            ? raw.repoUrl.trim()
            : typeof raw.url === "string"
              ? raw.url.trim()
              : "",
      previewUrl:
        typeof raw.previewUrl === "string" && raw.previewUrl.trim()
          ? raw.previewUrl.trim()
          : typeof raw.preview === "string"
            ? raw.preview.trim()
            : "",
      releaseNotes:
        typeof raw.releaseNotes === "string"
          ? raw.releaseNotes.trim()
          : typeof raw.changelog === "string"
            ? raw.changelog.trim()
            : "",
      tags: Array.isArray(raw.tags)
        ? raw.tags.filter((tag) => typeof tag === "string" && tag.trim()).map((tag) => tag.trim())
        : [],
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.trim() : "",
      sourceId: source.id,
      sourceName: source.name,
      sourceUrl: source.url,
      sourcePriority: source.priority
    });
  }

  return {
    ok: true,
    schemaVersion: Number(parsed.schemaVersion) || 1,
    generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
    organization: typeof parsed.organization === "string" ? parsed.organization : "",
    source,
    modules,
    errors
  };
}

/**
 * Merge multiple catalog sources deterministically.
 * Conflict resolution per module ID:
 *   1. Higher SemVer version wins.
 *   2. On equal SemVer version, lower sourcePriority number (higher precedence) wins.
 *
 * @param {Array<any>} [sourcePayloads]
 * @returns {{ modules: Array<object>, moduleMap: Record<string, object>, sourceCount: number, errors: string[] }}
 */
export function mergeCatalogSources(sourcePayloads = []) {
  const mergedMap = new Map();
  const errors = [];
  let sourceCount = 0;

  for (let i = 0; i < sourcePayloads.length; i += 1) {
    const item = sourcePayloads[i];
    if (!item) continue;

    let normalized;
    if (item.ok !== undefined && Array.isArray(item.modules) && item.source) {
      normalized = item;
    } else if (item.payload !== undefined) {
      normalized = normalizeCatalogPayload(item.payload, item.source || { id: `source-${i}`, priority: (i + 1) * 10 });
    } else {
      normalized = normalizeCatalogPayload(item, { id: `source-${i}`, priority: (i + 1) * 10 });
    }

    if (Array.isArray(normalized.errors) && normalized.errors.length > 0) {
      errors.push(...normalized.errors);
    }
    if (!normalized.ok) continue;
    sourceCount += 1;

    for (const entry of normalized.modules) {
      const existing = mergedMap.get(entry.id);
      const sourceRecord = {
        id: entry.sourceId,
        name: entry.sourceName,
        url: entry.sourceUrl,
        version: entry.version,
        priority: entry.sourcePriority
      };

      if (!existing) {
        mergedMap.set(entry.id, {
          ...entry,
          sources: [sourceRecord]
        });
        continue;
      }

      const verCmp = compareSemver(entry.version, existing.version);
      const shouldReplace =
        verCmp > 0 || (verCmp === 0 && entry.sourcePriority < existing.sourcePriority);

      const combinedSources = [...existing.sources, sourceRecord];
      if (shouldReplace) {
        mergedMap.set(entry.id, {
          ...entry,
          sources: combinedSources
        });
      } else {
        existing.sources = combinedSources;
      }
    }
  }

  const modules = Array.from(mergedMap.values()).sort((a, b) => {
    const orderA = CATEGORY_MAP[a.category]?.order ?? 999;
    const orderB = CATEGORY_MAP[b.category]?.order ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    return a.id.localeCompare(b.id);
  });

  const moduleMap = Object.fromEntries(modules.map((entry) => [entry.id, entry]));

  return {
    modules,
    moduleMap,
    sourceCount,
    errors
  };
}

/**
 * Compare installed ecosystem modules against merged remote catalog entries.
 *
 * @param {Iterable<any> | Map<string, any> | Record<string, any>} [installedModules]
 * @param {Array<object> | { modules: Array<object> }} [catalogEntries]
 * @param {{ includeLocalOnly?: boolean }} [options]
 * @returns {{ entries: Array<object>, summary: { total: number, updatesAvailable: number, upToDate: number, ahead: number, notInstalled: number, localOnly: number } }}
 */
export function buildCatalogComparison(installedModules = [], catalogEntries = [], options = {}) {
  const includeLocalOnly = options.includeLocalOnly !== false;
  const installedList = toModuleArray(installedModules);
  const installedMap = new Map();
  for (const mod of installedList) {
    if (mod && typeof mod.id === "string" && mod.id.trim()) {
      installedMap.set(mod.id.trim(), mod);
    }
  }

  const remoteList = Array.isArray(catalogEntries)
    ? catalogEntries
    : Array.isArray(catalogEntries?.modules)
      ? catalogEntries.modules
      : [];

  const entries = [];
  const seenIds = new Set();

  for (const remote of remoteList) {
    if (!remote || typeof remote.id !== "string" || !remote.id.trim()) continue;
    const id = remote.id.trim();
    seenIds.add(id);

    const local = installedMap.get(id) || null;
    let status = "not-installed";
    let updateAvailable = false;

    if (local) {
      const cmp = compareSemver(remote.version, local.version);
      if (cmp > 0) {
        status = "update-available";
        updateAvailable = true;
      } else if (cmp < 0) {
        status = "ahead";
      } else {
        status = "up-to-date";
      }
    }

    const category =
      (remote.category && CATEGORY_MAP[remote.category] ? remote.category : null) ||
      (local?.category && CATEGORY_MAP[local.category] ? local.category : null) ||
      DEFAULT_CATEGORY_ID;
    const categoryMeta = CATEGORY_MAP[category];

    entries.push({
      id,
      title: remote.title || local?.title || id,
      shortName: remote.shortName || local?.shortName || remote.title || id,
      category,
      icon: remote.icon || local?.icon || categoryMeta.icon,
      accent: remote.accent || local?.accent || categoryMeta.accent,
      edition: remote.edition || local?.edition || "public",
      description: remote.description || local?.description || "",
      installed: Boolean(local),
      active: Boolean(local?.active),
      localVersion: local?.version ? String(local.version) : null,
      remoteVersion: remote.version ? String(remote.version) : null,
      status,
      updateAvailable,
      manifest: remote.manifest || local?.manifest || "",
      download: remote.download || local?.download || "",
      repository: remote.repository || local?.url || "",
      previewUrl: remote.previewUrl || "",
      releaseNotes: remote.releaseNotes || "",
      tags: Array.isArray(remote.tags) ? [...remote.tags] : [],
      sourceId: remote.sourceId || "",
      sourceName: remote.sourceName || "",
      compatibility: remote.compatibility || local?.compatibility || null,
      updatedAt: remote.updatedAt || ""
    });
  }

  if (includeLocalOnly) {
    for (const local of installedMap.values()) {
      if (seenIds.has(local.id)) continue;
      const category = local.category && CATEGORY_MAP[local.category] ? local.category : DEFAULT_CATEGORY_ID;
      const categoryMeta = CATEGORY_MAP[category];

      entries.push({
        id: local.id,
        title: local.title || local.id,
        shortName: local.shortName || local.title || local.id,
        category,
        icon: local.icon || categoryMeta.icon,
        accent: local.accent || categoryMeta.accent,
        edition: local.edition || "public",
        description: local.description || "",
        installed: true,
        active: Boolean(local.active),
        localVersion: local.version ? String(local.version) : "0.0.0",
        remoteVersion: null,
        status: "local-only",
        updateAvailable: false,
        manifest: local.manifest || "",
        download: local.download || "",
        repository: local.url || "",
        previewUrl: "",
        releaseNotes: "",
        tags: [],
        sourceId: "local",
        sourceName: "Local Installation",
        compatibility: local.compatibility || null,
        updatedAt: ""
      });
    }
  }

  entries.sort((a, b) => {
    const rankA = STATUS_SORT_ORDER[a.status] ?? 99;
    const rankB = STATUS_SORT_ORDER[b.status] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return a.id.localeCompare(b.id);
  });

  const summary = {
    total: entries.length,
    updatesAvailable: entries.filter((e) => e.status === "update-available").length,
    upToDate: entries.filter((e) => e.status === "up-to-date").length,
    ahead: entries.filter((e) => e.status === "ahead").length,
    notInstalled: entries.filter((e) => e.status === "not-installed").length,
    localOnly: entries.filter((e) => e.status === "local-only").length
  };

  return { entries, summary };
}
