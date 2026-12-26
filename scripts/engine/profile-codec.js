/**
 * Ecosystem Configuration Profile Codec & One-Click Quality Preset Planner.
 *
 * Handles JSON snapshot serialization, sensitive setting exclusion, schema
 * validation, deep diff previews, and ecosystem-wide quality preset computation.
 *
 * Pure ESM: zero Foundry or DOM dependencies.
 */

import { MODULE_ID, QUALITY_PRESETS } from "../constants.js";

export const PROFILE_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Matches genuine credential/secret setting keys while explicitly avoiding
 * false positives on Foundry VTT TRPG "token" terms (e.g. tokenScale, tokenHud).
 */
const SENSITIVE_KEY_PATTERNS = Object.freeze([
  /(api[_\-.]?key|secret|password|passwd|credential|private[_\-.]?key|access[_\-.]?key|ssh[_\-.]?key|webhook|bearer|cookie|session[_\-.]?id|auth[_\-.]?header)/i,
  /(?:^|[_\-.])pat(?:$|[_\-.])/i,
  /(api|auth|access|refresh|bearer|oauth|github|discord|mcp|secret|private|session|csrf)[_\-.]?token/i,
  /token[_\-.]?(secret|key|auth|hash|password)/i,
  /personalAccessToken/i
]);

const PRESET_ALIAS_MAP = Object.freeze({
  eco: "eco",
  low: "eco",
  static: "eco",
  balanced: "balanced",
  lite: "balanced",
  medium: "balanced",
  ultra: "ultra",
  high: "ultra",
  full: "ultra"
});

/**
 * Deep equality comparison for JSON-compatible setting values.
 * @param {any} a
 * @param {any} b
 * @returns {boolean}
 */
function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (typeof a === "object") {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
      if (!deepEqual(a[key], b[key])) return false;
    }
    return true;
  }

  return false;
}

/**
 * Safely clone a JSON-compatible value while stripping forbidden prototype keys.
 * Returns { valid: false } for non-serializable values like functions/symbols/undefined.
 * @param {any} value
 * @returns {{ valid: boolean, value: any }}
 */
function sanitizeJsonValue(value) {
  if (value === null) return { valid: true, value: null };
  const t = typeof value;
  if (t === "string" || t === "boolean") return { valid: true, value };
  if (t === "number") {
    return Number.isFinite(value) ? { valid: true, value } : { valid: false, value: null };
  }
  if (t === "undefined" || t === "function" || t === "symbol" || t === "bigint") {
    return { valid: false, value: null };
  }

  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) {
      const cloned = sanitizeJsonValue(item);
      out.push(cloned.valid ? cloned.value : null);
    }
    return { valid: true, value: out };
  }

  if (t === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      const cloned = sanitizeJsonValue(v);
      if (cloned.valid) out[k] = cloned.value;
    }
    return { valid: true, value: out };
  }

  return { valid: false, value: null };
}

/**
 * Determine whether a setting key represents a secret, credential, webhook, or auth token
 * that should be excluded from portable ecosystem configuration snapshots.
 * @param {string} key
 * @param {{ sensitive?: boolean, name?: string, hint?: string }} [meta]
 * @returns {boolean}
 */
export function isSensitiveSettingKey(key, meta = {}) {
  if (meta?.sensitive === true) return true;
  if (typeof key !== "string") return false;
  const trimmed = key.trim();
  if (!trimmed) return false;

  for (const pattern of SENSITIVE_KEY_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  return false;
}

/**
 * Normalize a single module's setting entries from either an array of descriptors
 * or a plain key-value record.
 * @param {any} rawSettings
 * @returns {Array<{ key: string, value: any, scope: string, sensitive?: boolean, name?: string, hint?: string }>}
 */
function normalizeModuleSettingEntries(rawSettings) {
  if (!rawSettings) return [];
  if (Array.isArray(rawSettings)) {
    return rawSettings
      .filter((entry) => entry && typeof entry.key === "string" && entry.key.trim())
      .map((entry) => ({
        key: entry.key.trim(),
        value: entry.value,
        scope: entry.scope || "client",
        sensitive: Boolean(entry.sensitive),
        name: entry.name || "",
        hint: entry.hint || ""
      }));
  }

  if (rawSettings instanceof Map) {
    const out = [];
    for (const [key, entry] of rawSettings.entries()) {
      if (typeof key !== "string" || !key.trim()) continue;
      if (entry && typeof entry === "object" && Object.prototype.hasOwnProperty.call(entry, "value")) {
        out.push({
          key: key.trim(),
          value: entry.value,
          scope: entry.scope || "client",
          sensitive: Boolean(entry.sensitive),
          name: entry.name || "",
          hint: entry.hint || ""
        });
      } else {
        out.push({ key: key.trim(), value: entry, scope: "client" });
      }
    }
    return out;
  }

  if (typeof rawSettings === "object") {
    const out = [];
    for (const [key, entry] of Object.entries(rawSettings)) {
      if (FORBIDDEN_KEYS.has(key) || !key.trim()) continue;
      if (
        entry &&
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        Object.prototype.hasOwnProperty.call(entry, "value") &&
        (Object.prototype.hasOwnProperty.call(entry, "scope") ||
          Object.prototype.hasOwnProperty.call(entry, "registered") ||
          Object.prototype.hasOwnProperty.call(entry, "sensitive"))
      ) {
        out.push({
          key: key.trim(),
          value: entry.value,
          scope: entry.scope || "client",
          sensitive: Boolean(entry.sensitive),
          name: entry.name || "",
          hint: entry.hint || ""
        });
      } else {
        out.push({ key: key.trim(), value: entry, scope: "client" });
      }
    }
    return out;
  }

  return [];
}

/**
 * Encode an ecosystem configuration snapshot into a portable versioned profile object
 * (or JSON string when options.stringify === true).
 *
 * @param {Record<string, any>} [snapshot]
 * @param {object} [options]
 * @param {boolean} [options.includeWorldSettings=true]
 * @param {boolean} [options.includeClientSettings=true]
 * @param {boolean} [options.excludeSensitive=true]
 * @param {string} [options.hubVersion="1.0.0"]
 * @param {string} [options.exportedAt]
 * @param {string} [options.note=""]
 * @param {boolean} [options.stringify=false]
 * @param {boolean} [options.pretty=true]
 * @returns {Record<string, any> | string}
 */
export function encodeEcosystemProfile(snapshot = {}, options = {}) {
  const {
    includeWorldSettings = true,
    includeClientSettings = true,
    excludeSensitive = true,
    hubVersion = "1.0.0",
    exportedAt = new Date().toISOString(),
    note = "",
    stringify = false,
    pretty = true
  } = options;

  const moduleSources = new Map();

  // Support snapshot.modules = { [moduleId]: { version, settings } }
  if (snapshot?.modules && typeof snapshot.modules === "object") {
    const entries = snapshot.modules instanceof Map
      ? Array.from(snapshot.modules.entries())
      : Object.entries(snapshot.modules);

    for (const [moduleId, modData] of entries) {
      if (FORBIDDEN_KEYS.has(moduleId) || !moduleId) continue;
      if (!modData || typeof modData !== "object") continue;
      moduleSources.set(moduleId, {
        version: typeof modData.version === "string" ? modData.version : "",
        entries: normalizeModuleSettingEntries(modData.settings)
      });
    }
  }

  // Support snapshot.settingsByModule = { [moduleId]: Array | Object }
  if (snapshot?.settingsByModule && typeof snapshot.settingsByModule === "object") {
    const versionLookup = new Map();
    if (Array.isArray(snapshot.discoveredModules)) {
      for (const mod of snapshot.discoveredModules) {
        if (mod?.id) versionLookup.set(mod.id, mod.version || "");
      }
    }

    const entries = snapshot.settingsByModule instanceof Map
      ? Array.from(snapshot.settingsByModule.entries())
      : Object.entries(snapshot.settingsByModule);

    for (const [moduleId, rawSettings] of entries) {
      if (FORBIDDEN_KEYS.has(moduleId) || !moduleId) continue;
      if (moduleSources.has(moduleId)) continue;
      moduleSources.set(moduleId, {
        version: versionLookup.get(moduleId) || "",
        entries: normalizeModuleSettingEntries(rawSettings)
      });
    }
  }

  const modules = {};
  const skippedSensitiveKeys = [];
  let settingCount = 0;

  const sortedModuleIds = Array.from(moduleSources.keys()).sort((a, b) => a.localeCompare(b));
  for (const moduleId of sortedModuleIds) {
    const { version, entries } = moduleSources.get(moduleId);
    const settingsOut = {};

    const sortedEntries = [...entries].sort((a, b) => a.key.localeCompare(b.key));
    for (const entry of sortedEntries) {
      if (FORBIDDEN_KEYS.has(entry.key)) continue;
      if (entry.scope === "world" && !includeWorldSettings) continue;
      if (entry.scope !== "world" && !includeClientSettings) continue;

      if (excludeSensitive && isSensitiveSettingKey(entry.key, entry)) {
        skippedSensitiveKeys.push({ moduleId, key: entry.key });
        continue;
      }

      const cloned = sanitizeJsonValue(entry.value);
      if (!cloned.valid) continue;

      settingsOut[entry.key] = cloned.value;
      settingCount += 1;
    }

    if (Object.keys(settingsOut).length > 0) {
      modules[moduleId] = {
        version: version || "0.0.0",
        settings: settingsOut
      };
    }
  }

  const profile = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    format: "nyahr-ecosystem-profile",
    exportedAt,
    generator: {
      id: MODULE_ID,
      version: hubVersion
    },
    meta: {
      worldName: typeof snapshot?.worldName === "string" ? snapshot.worldName : snapshot?.meta?.worldName || "",
      systemId: typeof snapshot?.systemId === "string" ? snapshot.systemId : snapshot?.meta?.systemId || "",
      foundryVersion:
        typeof snapshot?.foundryVersion === "string" ? snapshot.foundryVersion : snapshot?.meta?.foundryVersion || "",
      note: typeof note === "string" ? note : ""
    },
    activeQualityPreset: snapshot?.activeQualityPreset || null,
    modules,
    skippedSensitiveKeys,
    summary: {
      moduleCount: Object.keys(modules).length,
      settingCount,
      skippedSensitiveCount: skippedSensitiveKeys.length
    }
  };

  if (stringify) {
    return JSON.stringify(profile, null, pretty ? 2 : 0);
  }
  return profile;
}

/**
 * Parse and validate an ecosystem profile from a JSON string or plain object.
 * Automatically sanitizes prototype-polluting keys and strips sensitive keys.
 *
 * @param {string | Record<string, any>} input
 * @returns {{ ok: boolean, profile: Record<string, any> | null, warnings: string[], error?: string }}
 */
export function parseEcosystemProfile(input) {
  const warnings = [];
  let raw = input;

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) {
      return { ok: false, profile: null, warnings, error: "Profile JSON input is empty." };
    }
    try {
      raw = JSON.parse(trimmed);
    } catch (err) {
      return { ok: false, profile: null, warnings, error: `Invalid profile JSON: ${err.message}` };
    }
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, profile: null, warnings, error: "Profile root must be a JSON object." };
  }

  const schemaVersion = Number(raw.schemaVersion);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    return { ok: false, profile: null, warnings, error: "Missing or invalid 'schemaVersion'." };
  }
  if (schemaVersion > PROFILE_SCHEMA_VERSION) {
    return {
      ok: false,
      profile: null,
      warnings,
      error: `Unsupported profile schemaVersion ${schemaVersion} (maximum supported: ${PROFILE_SCHEMA_VERSION}).`
    };
  }

  if (!raw.modules || typeof raw.modules !== "object" || Array.isArray(raw.modules)) {
    return { ok: false, profile: null, warnings, error: "Profile is missing a valid 'modules' object." };
  }

  const sanitizedModules = {};
  let settingCount = 0;

  for (const [moduleId, modEntry] of Object.entries(raw.modules)) {
    if (FORBIDDEN_KEYS.has(moduleId) || !moduleId.trim()) {
      warnings.push(`Ignored invalid module key '${moduleId}'.`);
      continue;
    }
    if (!modEntry || typeof modEntry !== "object" || Array.isArray(modEntry)) {
      warnings.push(`Ignored malformed module section '${moduleId}'.`);
      continue;
    }
    if (!modEntry.settings || typeof modEntry.settings !== "object" || Array.isArray(modEntry.settings)) {
      warnings.push(`Ignored module '${moduleId}' with missing 'settings' map.`);
      continue;
    }

    const cleanSettings = {};
    for (const [settingKey, settingValue] of Object.entries(modEntry.settings)) {
      if (FORBIDDEN_KEYS.has(settingKey) || !settingKey.trim()) {
        warnings.push(`Ignored forbidden setting key '${moduleId}.${settingKey}'.`);
        continue;
      }
      if (isSensitiveSettingKey(settingKey)) {
        warnings.push(`Stripped sensitive setting key '${moduleId}.${settingKey}' during import parse.`);
        continue;
      }
      const cloned = sanitizeJsonValue(settingValue);
      if (!cloned.valid) {
        warnings.push(`Ignored non-serializable value for '${moduleId}.${settingKey}'.`);
        continue;
      }
      cleanSettings[settingKey] = cloned.value;
      settingCount += 1;
    }

    sanitizedModules[moduleId] = {
      version: typeof modEntry.version === "string" ? modEntry.version : "0.0.0",
      settings: cleanSettings
    };
  }

  const profile = {
    schemaVersion,
    format: typeof raw.format === "string" ? raw.format : "nyahr-ecosystem-profile",
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    generator: raw.generator && typeof raw.generator === "object"
      ? {
          id: typeof raw.generator.id === "string" ? raw.generator.id : MODULE_ID,
          version: typeof raw.generator.version === "string" ? raw.generator.version : ""
        }
      : { id: MODULE_ID, version: "" },
    meta: raw.meta && typeof raw.meta === "object"
      ? {
          worldName: typeof raw.meta.worldName === "string" ? raw.meta.worldName : "",
          systemId: typeof raw.meta.systemId === "string" ? raw.meta.systemId : "",
          foundryVersion: typeof raw.meta.foundryVersion === "string" ? raw.meta.foundryVersion : "",
          note: typeof raw.meta.note === "string" ? raw.meta.note : ""
        }
      : { worldName: "", systemId: "", foundryVersion: "", note: "" },
    activeQualityPreset: typeof raw.activeQualityPreset === "string" ? raw.activeQualityPreset : null,
    modules: sanitizedModules,
    summary: {
      moduleCount: Object.keys(sanitizedModules).length,
      settingCount
    }
  };

  return { ok: true, profile, warnings };
}

/**
 * Build a normalized lookup map of currently installed modules and registered settings
 * from flexible snapshot shapes.
 * @param {Record<string, any>} currentSnapshot
 * @returns {{ installedSet: Set<string> | null, settingsMap: Map<string, Map<string, { value: any, scope: string, registered: boolean }>> }}
 */
function buildCurrentSettingsLookup(currentSnapshot = {}) {
  const settingsMap = new Map();
  let installedSet = null;

  if (currentSnapshot?.installedModuleIds) {
    installedSet = new Set(
      Array.isArray(currentSnapshot.installedModuleIds)
        ? currentSnapshot.installedModuleIds
        : currentSnapshot.installedModuleIds instanceof Set
          ? Array.from(currentSnapshot.installedModuleIds)
          : []
    );
  }

  const registerModuleEntries = (moduleId, rawSettings, markInstalled = true) => {
    if (!moduleId) return;
    if (markInstalled && installedSet) installedSet.add(moduleId);
    const modMap = settingsMap.get(moduleId) || new Map();
    for (const entry of normalizeModuleSettingEntries(rawSettings)) {
      modMap.set(entry.key, {
        value: entry.value,
        scope: entry.scope || "client",
        registered: true
      });
    }
    settingsMap.set(moduleId, modMap);
  };

  if (currentSnapshot?.modules && typeof currentSnapshot.modules === "object") {
    if (!installedSet) installedSet = new Set();
    const entries = currentSnapshot.modules instanceof Map
      ? Array.from(currentSnapshot.modules.entries())
      : Object.entries(currentSnapshot.modules);
    for (const [moduleId, modData] of entries) {
      if (!modData || typeof modData !== "object") continue;
      if (modData.installed !== false) {
        installedSet.add(moduleId);
      }
      registerModuleEntries(moduleId, modData.settings, modData.installed !== false);
    }
  }

  if (currentSnapshot?.settingsByModule && typeof currentSnapshot.settingsByModule === "object") {
    if (!installedSet) installedSet = new Set();
    const entries = currentSnapshot.settingsByModule instanceof Map
      ? Array.from(currentSnapshot.settingsByModule.entries())
      : Object.entries(currentSnapshot.settingsByModule);
    for (const [moduleId, rawSettings] of entries) {
      registerModuleEntries(moduleId, rawSettings, true);
    }
  }

  return { installedSet, settingsMap };
}

/**
 * Compute a dry-run diff plan between an imported ecosystem profile and the current
 * world/client settings state.
 *
 * @param {string | Record<string, any>} profileOrInput
 * @param {Record<string, any>} [currentSnapshot]
 * @param {{ isGM?: boolean, moduleIds?: string[] | Set<string> }} [options]
 * @returns {{ ok: boolean, error?: string, warnings: string[], changes: Array<object>, unchanged: Array<object>, skipped: Array<object>, byModule: Record<string, object>, summary: object }}
 */
export function diffEcosystemProfile(profileOrInput, currentSnapshot = {}, options = {}) {
  const isGM = options.isGM !== false;
  const allowModules = options.moduleIds
    ? new Set(Array.isArray(options.moduleIds) ? options.moduleIds : Array.from(options.moduleIds))
    : null;

  let profile = null;
  let warnings = [];

  if (profileOrInput && typeof profileOrInput === "object" && profileOrInput.ok === true && profileOrInput.profile) {
    profile = profileOrInput.profile;
    warnings = Array.isArray(profileOrInput.warnings) ? [...profileOrInput.warnings] : [];
  } else {
    const parsed = parseEcosystemProfile(profileOrInput);
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        warnings: parsed.warnings,
        changes: [],
        unchanged: [],
        skipped: [],
        byModule: {},
        summary: {
          totalTargetSettings: 0,
          changeCount: 0,
          unchangedCount: 0,
          skippedCount: 0,
          affectedModules: 0
        }
      };
    }
    profile = parsed.profile;
    warnings = parsed.warnings;
  }

  const { installedSet, settingsMap } = buildCurrentSettingsLookup(currentSnapshot);
  const changes = [];
  const unchanged = [];
  const skipped = [];
  const byModule = {};
  const affectedModules = new Set();
  let totalTargetSettings = 0;

  for (const [moduleId, modEntry] of Object.entries(profile.modules)) {
    byModule[moduleId] = { changes: [], unchanged: [], skipped: [] };

    for (const [key, targetValue] of Object.entries(modEntry.settings || {})) {
      totalTargetSettings += 1;

      if (allowModules && !allowModules.has(moduleId)) {
        const record = { moduleId, key, after: targetValue, reason: "filtered-module" };
        skipped.push(record);
        byModule[moduleId].skipped.push(record);
        continue;
      }

      if (isSensitiveSettingKey(key)) {
        const record = { moduleId, key, reason: "sensitive-key" };
        skipped.push(record);
        byModule[moduleId].skipped.push(record);
        continue;
      }

      if (installedSet && !installedSet.has(moduleId)) {
        const record = { moduleId, key, after: targetValue, reason: "module-not-installed" };
        skipped.push(record);
        byModule[moduleId].skipped.push(record);
        continue;
      }

      const modSettings = settingsMap.get(moduleId);
      if (!modSettings || !modSettings.has(key)) {
        const record = { moduleId, key, after: targetValue, reason: "setting-not-registered" };
        skipped.push(record);
        byModule[moduleId].skipped.push(record);
        continue;
      }

      const current = modSettings.get(key);
      if (current.scope === "world" && !isGM) {
        const record = {
          moduleId,
          key,
          scope: current.scope,
          before: current.value,
          after: targetValue,
          reason: "gm-only-world-setting"
        };
        skipped.push(record);
        byModule[moduleId].skipped.push(record);
        continue;
      }

      if (deepEqual(current.value, targetValue)) {
        const record = { moduleId, key, scope: current.scope, value: current.value };
        unchanged.push(record);
        byModule[moduleId].unchanged.push(record);
        continue;
      }

      const change = {
        moduleId,
        key,
        scope: current.scope,
        before: current.value,
        after: targetValue,
        action: "update"
      };
      changes.push(change);
      byModule[moduleId].changes.push(change);
      affectedModules.add(moduleId);
    }
  }

  return {
    ok: true,
    warnings,
    changes,
    unchanged,
    skipped,
    byModule,
    summary: {
      totalTargetSettings,
      changeCount: changes.length,
      unchangedCount: unchanged.length,
      skippedCount: skipped.length,
      affectedModules: affectedModules.size
    }
  };
}

/**
 * Compute an ecosystem-wide settings mutation plan for a one-click quality preset
 * ("eco" -> low, "balanced" -> balanced, "ultra" -> high).
 *
 * @param {string} presetId
 * @param {Array<Record<string, any>>} [discoveredModules]
 * @param {Map<string, any> | Record<string, any>} [currentSettingsByModule]
 * @param {{ isGM?: boolean, includeInactive?: boolean, onlyRegistered?: boolean }} [options]
 * @returns {Record<string, any>}
 */
export function computeQualityPresetPlan(
  presetId,
  discoveredModules = [],
  currentSettingsByModule = {},
  options = {}
) {
  const normalizedKey = typeof presetId === "string" ? PRESET_ALIAS_MAP[presetId.trim().toLowerCase()] : null;
  if (!normalizedKey || !QUALITY_PRESETS[normalizedKey]) {
    return {
      ok: false,
      error: `Unknown quality preset '${presetId ?? ""}'. Expected 'eco', 'balanced', or 'ultra'.`,
      presetId: null,
      preset: null,
      level: null,
      changes: [],
      unchanged: [],
      skipped: [],
      summary: {
        modulesScanned: 0,
        modulesAffected: 0,
        changeCount: 0,
        unchangedCount: 0,
        skippedCount: 0
      }
    };
  }

  const preset = QUALITY_PRESETS[normalizedKey];
  const level = preset.level;
  const isGM = options.isGM !== false;
  const includeInactive = Boolean(options.includeInactive);
  const onlyRegistered = options.onlyRegistered !== false;

  const { settingsMap } = buildCurrentSettingsLookup({ settingsByModule: currentSettingsByModule });

  const changes = [];
  const unchanged = [];
  const skipped = [];
  const affectedModules = new Set();
  let modulesScanned = 0;

  for (const mod of discoveredModules) {
    if (!mod || typeof mod.id !== "string") continue;
    if (!includeInactive && !mod.active) continue;
    modulesScanned += 1;

    const rules = Array.isArray(mod.qualitySettings) ? mod.qualitySettings : [];
    if (rules.length === 0) continue;

    const modSettings = settingsMap.get(mod.id) || null;

    for (const rule of rules) {
      if (!rule || typeof rule.key !== "string" || !rule.key.trim()) continue;
      const key = rule.key.trim();
      const targetValue = rule[level];
      if (targetValue === undefined) continue;

      const hasCurrentEntry = Boolean(modSettings && modSettings.has(key));
      if (onlyRegistered && modSettings && !hasCurrentEntry) {
        skipped.push({
          moduleId: mod.id,
          key,
          reason: "setting-not-registered"
        });
        continue;
      }

      const currentEntry = hasCurrentEntry ? modSettings.get(key) : null;
      const scope = currentEntry?.scope || rule.scope || "client";

      if (scope === "world" && !isGM) {
        skipped.push({
          moduleId: mod.id,
          key,
          scope,
          after: targetValue,
          reason: "gm-only-world-setting"
        });
        continue;
      }

      const currentValue = currentEntry ? currentEntry.value : undefined;
      if (currentEntry && deepEqual(currentValue, targetValue)) {
        unchanged.push({
          moduleId: mod.id,
          key,
          scope,
          value: currentValue,
          source: rule.source || "declared"
        });
        continue;
      }

      changes.push({
        moduleId: mod.id,
        moduleTitle: mod.title || mod.id,
        key,
        scope,
        before: currentValue,
        after: targetValue,
        source: rule.source || "declared"
      });
      affectedModules.add(mod.id);
    }
  }

  return {
    ok: true,
    presetId: normalizedKey,
    preset,
    level,
    changes,
    unchanged,
    skipped,
    summary: {
      modulesScanned,
      modulesAffected: affectedModules.size,
      changeCount: changes.length,
      unchangedCount: unchanged.length,
      skippedCount: skipped.length
    }
  };
}
