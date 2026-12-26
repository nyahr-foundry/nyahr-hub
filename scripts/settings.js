/**
 * NYAHR Hub — Foundry VTT Settings Registration & Normalized Accessors
 *
 * Registers `nyahr-hub.consolidateSceneControls` (default: false) matching
 * `nyahr-tactical-ui`'s `isHubConsolidatingControls()` handoff contract, plus
 * pinned toolbox tools, catalog sources, custom managed module IDs, quality presets,
 * update check preference, and remembered active tab.
 */

import {
  MODULE_ID,
  SETTINGS_KEYS,
  DEFAULT_CATALOG_SOURCES
} from "./constants.js";

const VALID_QUALITY_IDS = new Set(["eco", "balanced", "ultra"]);
const VALID_TABS = new Set(["deck", "settings", "health", "catalog"]);
const MAX_PINNED_TOOLS = 3;

let settingsCacheByRef = new WeakMap();

function resolveSettingsRef(gameRef) {
  if (!gameRef || typeof gameRef !== "object") return null;
  if (gameRef.settings && typeof gameRef.settings === "object") return gameRef.settings;
  if (typeof gameRef.get === "function") return gameRef;
  return null;
}

function getSettingsCacheEntry(settingsRef) {
  if (!settingsRef) return null;
  let entry = settingsCacheByRef.get(settingsRef);
  if (!entry) {
    entry = {
      values: new Map(),
      state: null,
      stateRegistrySize: -1,
      getFn: settingsRef.get
    };
    settingsCacheByRef.set(settingsRef, entry);
  } else if (entry.getFn !== settingsRef.get) {
    entry.values.clear();
    entry.state = null;
    entry.stateRegistrySize = -1;
    entry.getFn = settingsRef.get;
  }
  return entry;
}

function cloneHubSettingsState(state) {
  return {
    consolidateSceneControls: state.consolidateSceneControls,
    pinnedToolboxTools: [...state.pinnedToolboxTools],
    catalogSources: state.catalogSources.map((src) => ({ ...src })),
    customManagedModuleIds: [...state.customManagedModuleIds],
    activeQualityPreset: state.activeQualityPreset,
    recommendedQualityPreset: state.recommendedQualityPreset,
    autoCheckUpdates: state.autoCheckUpdates,
    lastActiveTab: state.lastActiveTab
  };
}

/**
 * Explicitly invalidate cached `nyahr-hub` setting values and derived state.
 * - `invalidateHubSettingsCache()` clears all cached `game.settings` references.
 * - `invalidateHubSettingsCache(key)` invalidates a single key on `globalThis.game`.
 * - `invalidateHubSettingsCache(gameRef)` clears all cached keys for `gameRef.settings`.
 * - `invalidateHubSettingsCache(gameRef, key)` invalidates a single key and derived state for `gameRef.settings`.
 *
 * @param {any} [gameRefOrKey]
 * @param {string} [key]
 */
export function invalidateHubSettingsCache(gameRefOrKey, key) {
  if (gameRefOrKey === undefined && key === undefined) {
    settingsCacheByRef = new WeakMap();
    return;
  }

  let targetGameRef = gameRefOrKey;
  let targetKey = key;
  if (typeof gameRefOrKey === "string") {
    targetGameRef = globalThis.game;
    targetKey = gameRefOrKey;
  }

  const settingsRef = resolveSettingsRef(targetGameRef);
  if (!settingsRef) return;

  if (typeof targetKey === "string" && targetKey) {
    const entry = settingsCacheByRef.get(settingsRef);
    if (entry) {
      entry.values.delete(targetKey);
      entry.state = null;
      entry.stateRegistrySize = -1;
    }
    return;
  }

  settingsCacheByRef.delete(settingsRef);
}

function cloneCatalogSource(entry, idx = 0) {
  if (!entry) return null;
  if (typeof entry === "string") {
    const url = entry.trim();
    if (!url) return null;
    return {
      id: `source-${idx + 1}`,
      label: `Catalog Source ${idx + 1}`,
      url,
      enabled: true,
      builtin: false
    };
  }
  if (typeof entry !== "object") return null;
  const url = String(entry.url || "").trim();
  if (!url) return null;
  return {
    id: String(entry.id || `source-${idx + 1}`).trim(),
    label: String(entry.label || entry.name || entry.id || url).trim(),
    url,
    enabled: entry.enabled !== false,
    builtin: Boolean(entry.builtin)
  };
}

export function cloneDefaultCatalogSources() {
  if (!Array.isArray(DEFAULT_CATALOG_SOURCES)) return [];
  return DEFAULT_CATALOG_SOURCES.map((entry, idx) => cloneCatalogSource(entry, idx)).filter(Boolean);
}

function parseArrayLike(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        /* fallback to delimiter split */
      }
    }
    return trimmed
      .split(/[\r\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return null;
}

export function normalizePinnedTools(raw) {
  const arr = parseArrayLike(raw);
  if (!arr) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const key = String(item || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= MAX_PINNED_TOOLS) break;
  }
  return out;
}

export function normalizeCustomManagedIds(raw) {
  const arr = parseArrayLike(raw);
  if (!arr) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const id = String(item || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function normalizeCatalogSources(raw) {
  if (raw === undefined || raw === null) {
    return cloneDefaultCatalogSources();
  }
  const arr = parseArrayLike(raw);
  if (!arr) return cloneDefaultCatalogSources();
  const out = [];
  const seen = new Set();
  for (let i = 0; i < arr.length; i++) {
    const normalized = cloneCatalogSource(arr[i], i);
    if (!normalized) continue;
    const dedupKey = `${normalized.id}|${normalized.url}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(normalized);
  }
  return out;
}

export function getDefaultHubSettings() {
  return {
    [SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS]: false,
    [SETTINGS_KEYS.PINNED_TOOLS]: [],
    [SETTINGS_KEYS.CATALOG_SOURCES]: cloneDefaultCatalogSources(),
    [SETTINGS_KEYS.CUSTOM_MANAGED_IDS]: [],
    [SETTINGS_KEYS.ACTIVE_QUALITY_PRESET]: "balanced",
    [SETTINGS_KEYS.RECOMMENDED_QUALITY_PRESET]: "balanced",
    [SETTINGS_KEYS.AUTO_CHECK_UPDATES]: false,
    [SETTINGS_KEYS.LAST_TAB]: "deck"
  };
}

export function readHubSetting(key, gameRef = globalThis.game) {
  const settingsRef = resolveSettingsRef(gameRef);
  if (settingsRef) {
    const entry = getSettingsCacheEntry(settingsRef);
    if (entry.values.has(key)) {
      return entry.values.get(key);
    }
    try {
      const fullKey = `${MODULE_ID}.${key}`;
      const hasSetting =
        typeof settingsRef.settings?.has === "function"
          ? settingsRef.settings.has(fullKey)
          : typeof settingsRef.get === "function";

      if (hasSetting) {
        const value = settingsRef.get(MODULE_ID, key);
        if (value !== undefined) {
          entry.values.set(key, value);
          return value;
        }
      }
    } catch {
      /* fall through to defaults before registration */
    }
  }
  return getDefaultHubSettings()[key];
}

export async function writeHubSetting(key, value, gameRef = globalThis.game) {
  if (typeof gameRef?.settings?.set !== "function") {
    return { ok: false, key, value, reason: "settings-unavailable" };
  }
  const fullKey = `${MODULE_ID}.${key}`;
  const config = gameRef?.settings?.settings?.get?.(fullKey);
  if (config?.scope === "world" && gameRef?.user && !gameRef.user.isGM) {
    return { ok: false, key, value, reason: "gm-required" };
  }
  try {
    invalidateHubSettingsCache(gameRef, key);
    await gameRef.settings.set(MODULE_ID, key, value);
    const settingsRef = resolveSettingsRef(gameRef);
    const entry = settingsRef ? settingsCacheByRef.get(settingsRef) : null;
    if (entry && (!entry.values.has(key) || entry.values.get(key) !== value)) {
      invalidateHubSettingsCache(gameRef, key);
    }
    return { ok: true, key, value };
  } catch (err) {
    invalidateHubSettingsCache(gameRef, key);
    return {
      ok: false,
      key,
      value,
      reason: err instanceof Error ? err.message : String(err)
    };
  }
}

export function getHubSettingsState(gameRef = globalThis.game) {
  const settingsRef = resolveSettingsRef(gameRef);
  const entry = settingsRef ? getSettingsCacheEntry(settingsRef) : null;
  const registrySize = typeof settingsRef?.settings?.size === "number" ? settingsRef.settings.size : -1;

  if (entry?.state && entry.stateRegistrySize === registrySize) {
    return cloneHubSettingsState(entry.state);
  }

  const activeRaw = String(readHubSetting(SETTINGS_KEYS.ACTIVE_QUALITY_PRESET, gameRef) || "balanced");
  const recommendedRaw = String(readHubSetting(SETTINGS_KEYS.RECOMMENDED_QUALITY_PRESET, gameRef) || "balanced");
  const lastTabRaw = String(readHubSetting(SETTINGS_KEYS.LAST_TAB, gameRef) || "deck");

  const computed = {
    consolidateSceneControls: Boolean(readHubSetting(SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS, gameRef)),
    pinnedToolboxTools: normalizePinnedTools(readHubSetting(SETTINGS_KEYS.PINNED_TOOLS, gameRef)),
    catalogSources: normalizeCatalogSources(readHubSetting(SETTINGS_KEYS.CATALOG_SOURCES, gameRef)),
    customManagedModuleIds: normalizeCustomManagedIds(readHubSetting(SETTINGS_KEYS.CUSTOM_MANAGED_IDS, gameRef)),
    activeQualityPreset: VALID_QUALITY_IDS.has(activeRaw) ? activeRaw : "balanced",
    recommendedQualityPreset: VALID_QUALITY_IDS.has(recommendedRaw) ? recommendedRaw : "balanced",
    autoCheckUpdates: readHubSetting(SETTINGS_KEYS.AUTO_CHECK_UPDATES, gameRef) !== false,
    lastActiveTab: VALID_TABS.has(lastTabRaw) ? lastTabRaw : "deck"
  };

  if (entry) {
    entry.state = computed;
    entry.stateRegistrySize = registrySize;
    return cloneHubSettingsState(computed);
  }

  return computed;
}

/**
 * Register all Foundry VTT settings for `nyahr-hub`.
 *
 * @param {(change: { key: string, value: any, state: ReturnType<typeof getHubSettingsState> }) => void} [onChange]
 * @param {any} [gameRef]
 */
export function registerHubSettings(onChange = null, gameRef = globalThis.game) {
  if (!gameRef?.settings?.register) return false;
  invalidateHubSettingsCache(gameRef);

  const notify = (key) => (value) => {
    invalidateHubSettingsCache(gameRef, key);
    try {
      onChange?.({ key, value, state: getHubSettingsState(gameRef) });
    } catch (err) {
      console.warn(`[${MODULE_ID}] Error handling setting change for ${key}`, err);
    }
  };

  const qualityChoices = {
    eco: "NYAHR_HUB.QualityPresets.Eco",
    balanced: "NYAHR_HUB.QualityPresets.Balanced",
    ultra: "NYAHR_HUB.QualityPresets.Ultra"
  };

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS, {
    name: "NYAHR_HUB.Settings.ConsolidateSceneControls.Name",
    hint: "NYAHR_HUB.Settings.ConsolidateSceneControls.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: notify(SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.PINNED_TOOLS, {
    name: "NYAHR_HUB.Settings.PinnedToolboxTools.Name",
    hint: "NYAHR_HUB.Settings.PinnedToolboxTools.Hint",
    scope: "client",
    config: false,
    type: Array,
    default: [],
    onChange: notify(SETTINGS_KEYS.PINNED_TOOLS)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.CATALOG_SOURCES, {
    name: "NYAHR_HUB.Settings.CatalogSources.Name",
    hint: "NYAHR_HUB.Settings.CatalogSources.Hint",
    scope: "world",
    config: false,
    type: Array,
    default: cloneDefaultCatalogSources(),
    onChange: notify(SETTINGS_KEYS.CATALOG_SOURCES)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.CUSTOM_MANAGED_IDS, {
    name: "NYAHR_HUB.Settings.CustomManagedModuleIds.Name",
    hint: "NYAHR_HUB.Settings.CustomManagedModuleIds.Hint",
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: notify(SETTINGS_KEYS.CUSTOM_MANAGED_IDS)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.ACTIVE_QUALITY_PRESET, {
    name: "NYAHR_HUB.Settings.ActiveQualityPreset.Name",
    hint: "NYAHR_HUB.Settings.ActiveQualityPreset.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: qualityChoices,
    default: "balanced",
    onChange: notify(SETTINGS_KEYS.ACTIVE_QUALITY_PRESET)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.RECOMMENDED_QUALITY_PRESET, {
    name: "NYAHR_HUB.Settings.RecommendedQualityPreset.Name",
    hint: "NYAHR_HUB.Settings.RecommendedQualityPreset.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: qualityChoices,
    default: "balanced",
    onChange: notify(SETTINGS_KEYS.RECOMMENDED_QUALITY_PRESET)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.AUTO_CHECK_UPDATES, {
    name: "NYAHR_HUB.Settings.AutoCheckUpdates.Name",
    hint: "NYAHR_HUB.Settings.AutoCheckUpdates.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: notify(SETTINGS_KEYS.AUTO_CHECK_UPDATES)
  });

  gameRef.settings.register(MODULE_ID, SETTINGS_KEYS.LAST_TAB, {
    name: "NYAHR_HUB.Settings.LastActiveTab.Name",
    hint: "NYAHR_HUB.Settings.LastActiveTab.Hint",
    scope: "client",
    config: false,
    type: String,
    default: "deck",
    onChange: notify(SETTINGS_KEYS.LAST_TAB)
  });

  return true;
}
