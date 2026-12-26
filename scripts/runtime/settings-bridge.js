/**
 * NYAHR Hub — Native Foundry `game.settings` Bridge, Quality Presets & Profile Manager
 *
 * Reads and writes sibling module settings exclusively through Foundry's native
 * `game.settings` API without mutating any child module code. Provides cross-module
 * keyword search, 3-tier ecosystem quality preset application (eco / balanced / ultra),
 * and versioned campaign profile export / dry-run diff / import.
 */

import {
  HOOK_NAMES,
  MODULE_ID,
  QUALITY_PRESETS,
  SETTINGS_KEYS
} from "../constants.js";
import {
  computeQualityPresetPlan,
  diffEcosystemProfile,
  encodeEcosystemProfile,
  isSensitiveSettingKey,
  parseEcosystemProfile
} from "../engine/index.js";
import { readHubSetting, writeHubSetting } from "../settings.js";

function localizeMaybe(gameRef, value) {
  if (typeof value !== "string" || !value) return "";
  try {
    if (gameRef?.i18n?.has?.(value)) {
      return gameRef.i18n.localize(value);
    }
    const localized = gameRef?.i18n?.localize?.(value);
    if (localized && localized !== value) return localized;
  } catch {
    /* fallback */
  }
  return value;
}

function getMapEntries(mapLike) {
  if (!mapLike) return [];
  if (typeof mapLike.entries === "function") return Array.from(mapLike.entries());
  if (typeof mapLike === "object") return Object.entries(mapLike);
  return [];
}

function inferSettingTypeName(config, value) {
  if (config?.choices && typeof config.choices === "object" && Object.keys(config.choices).length > 0) {
    return "choices";
  }
  if (config?.type === Boolean || config?.type === "boolean" || typeof value === "boolean") {
    return "boolean";
  }
  if (config?.type === Number || config?.type === "number" || typeof value === "number") {
    return "number";
  }
  if (config?.type === Array || config?.type === "array" || Array.isArray(value)) {
    return "array";
  }
  if (
    config?.type === Object ||
    config?.type === "object" ||
    (value !== null && typeof value === "object")
  ) {
    return "object";
  }
  return "string";
}

function coerceSettingValue(config, rawValue) {
  if (config?.choices && typeof config.choices === "object") {
    const strVal = String(rawValue);
    if (Object.prototype.hasOwnProperty.call(config.choices, rawValue)) {
      return rawValue;
    }
    if (Object.prototype.hasOwnProperty.call(config.choices, strVal)) {
      return strVal;
    }
    const numVal = Number(rawValue);
    if (Number.isFinite(numVal) && Object.prototype.hasOwnProperty.call(config.choices, numVal)) {
      return numVal;
    }
    return rawValue;
  }

  if (config?.type === Boolean || config?.type === "boolean") {
    if (typeof rawValue === "string") {
      const lowered = rawValue.trim().toLowerCase();
      if (lowered === "false" || lowered === "0" || lowered === "") return false;
      if (lowered === "true" || lowered === "1") return true;
    }
    return Boolean(rawValue);
  }

  if (config?.type === Number || config?.type === "number") {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      return typeof config.default === "number" ? config.default : 0;
    }
    if (config.range && typeof config.range === "object") {
      let clamped = parsed;
      if (typeof config.range.min === "number") clamped = Math.max(config.range.min, clamped);
      if (typeof config.range.max === "number") clamped = Math.min(config.range.max, clamped);
      return clamped;
    }
    return parsed;
  }

  if (config?.type === Array || config?.type === "array") {
    if (Array.isArray(rawValue)) return rawValue;
    if (typeof rawValue === "string") {
      try {
        const parsed = JSON.parse(rawValue);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        /* ignore */
      }
    }
    return Array.isArray(config.default) ? [...config.default] : [];
  }

  if (config?.type === Object || config?.type === "object") {
    if (rawValue && typeof rawValue === "object") return rawValue;
    if (typeof rawValue === "string") {
      try {
        const parsed = JSON.parse(rawValue);
        if (parsed && typeof parsed === "object") return parsed;
      } catch {
        /* ignore */
      }
    }
    return config.default ?? {};
  }

  return rawValue === undefined || rawValue === null ? "" : String(rawValue);
}

function normalizeChoices(gameRef, choices) {
  if (!choices || typeof choices !== "object") return null;
  const normalized = {};
  for (const [k, v] of Object.entries(choices)) {
    normalized[k] = localizeMaybe(gameRef, String(v ?? k));
  }
  return normalized;
}

export class SettingsBridge {
  constructor({
    gameRef = null,
    hooksRef = null,
    getModules = () => []
  } = {}) {
    this._gameRef = gameRef;
    this._hooksRef = hooksRef;
    this._getModules = getModules;
  }

  _game() {
    return this._gameRef || globalThis.game;
  }

  _hooks() {
    return this._hooksRef || globalThis.Hooks;
  }

  _isGM() {
    const g = this._game();
    if (!g?.user) return true;
    return Boolean(g.user.isGM);
  }

  _readSettingSafe(moduleId, key, fallback) {
    const g = this._game();
    try {
      if (typeof g?.settings?.get === "function") {
        const val = g.settings.get(moduleId, key);
        return val !== undefined ? val : fallback;
      }
    } catch {
      /* fallback */
    }
    return fallback;
  }

  _getRegisteredSettingConfig(moduleId, key) {
    const g = this._game();
    const map = g?.settings?.settings;
    if (!map) return null;
    const fullKey = `${moduleId}.${key}`;
    if (typeof map.get === "function") return map.get(fullKey) || null;
    return map[fullKey] || null;
  }

  /**
   * List configurable settings and menus registered by a specific module.
   *
   * @param {string} moduleId
   * @param {{ includeHidden?: boolean }} [options]
   */
  listModuleSettings(moduleId, { includeHidden = false } = {}) {
    const id = String(moduleId || "").trim();
    const g = this._game();
    const isGM = this._isGM();
    const settings = [];
    const menus = [];

    if (!id || !g?.settings) {
      return { moduleId: id, settings, menus, items: [] };
    }

    for (const [fullKey, config] of getMapEntries(g.settings.settings)) {
      if (!config || typeof config !== "object") continue;
      const dotIdx = String(fullKey).indexOf(".");
      const namespace = config.namespace || (dotIdx > 0 ? String(fullKey).slice(0, dotIdx) : "");
      const key = config.key || (dotIdx > 0 ? String(fullKey).slice(dotIdx + 1) : String(fullKey));
      if (namespace !== id || !key) continue;

      const isVisible = config.config !== false;
      if (!includeHidden && !isVisible) continue;

      const scope = config.scope || "world";
      const value = this._readSettingSafe(id, key, config.default);
      const typeName = inferSettingTypeName(config, value);
      const localizedChoices = normalizeChoices(g, config.choices);

      settings.push({
        fullKey: `${id}.${key}`,
        moduleId: id,
        namespace: id,
        key,
        name: localizeMaybe(g, config.name || key),
        rawName: config.name || key,
        hint: localizeMaybe(g, config.hint || ""),
        scope,
        config: isVisible,
        isMenu: false,
        type: config.type || typeName,
        typeName,
        value,
        defaultValue: config.default,
        choices: localizedChoices,
        range: config.range ? { ...config.range } : null,
        requiresReload: Boolean(config.requiresReload),
        editable: scope !== "world" || isGM,
        sensitive: isSensitiveSettingKey(key)
      });
    }

    for (const [fullKey, menu] of getMapEntries(g.settings.menus)) {
      if (!menu || typeof menu !== "object") continue;
      const dotIdx = String(fullKey).indexOf(".");
      const namespace = menu.namespace || (dotIdx > 0 ? String(fullKey).slice(0, dotIdx) : "");
      const key = menu.key || (dotIdx > 0 ? String(fullKey).slice(dotIdx + 1) : String(fullKey));
      if (namespace !== id || !key) continue;

      const restricted = Boolean(menu.restricted);
      menus.push({
        fullKey: `${id}.${key}`,
        moduleId: id,
        namespace: id,
        key,
        menuKey: key,
        name: localizeMaybe(g, menu.name || key),
        label: localizeMaybe(g, menu.label || menu.name || key),
        buttonLabel: localizeMaybe(g, menu.label || menu.name || key),
        hint: localizeMaybe(g, menu.hint || ""),
        icon: menu.icon || "fa-solid fa-sliders",
        isMenu: true,
        type: "menu",
        typeName: "menu",
        scope: restricted ? "world" : "client",
        restricted,
        editable: !restricted || isGM
      });
    }

    return {
      moduleId: id,
      settings,
      menus,
      items: [...menus, ...settings]
    };
  }

  /**
   * Flat combined list of menus + settings for a module (convenience for UI rendering).
   */
  getModuleSettingItems(moduleId, options = {}) {
    return this.listModuleSettings(moduleId, options).items;
  }

  /**
   * Search settings and menus across all discovered NYA modules by keyword.
   *
   * @param {string} query
   * @param {Array<Record<string, any>> | null} [modules]
   * @param {{ includeHidden?: boolean }} [options]
   */
  searchSettings(query, modules = null, { includeHidden = false } = {}) {
    const rawQuery = String(query || "").trim().toLowerCase();
    const tokens = rawQuery ? rawQuery.split(/\s+/).filter(Boolean) : [];
    const targetModules = Array.isArray(modules) ? modules : this._getModules();

    const results = [];
    for (const mod of targetModules) {
      if (!mod?.id) continue;
      const { settings, menus } = this.listModuleSettings(mod.id, { includeHidden });

      for (const setting of settings) {
        if (tokens.length > 0) {
          const choicesText = setting.choices
            ? Object.entries(setting.choices)
                .map(([k, v]) => `${k} ${v}`)
                .join(" ")
            : "";
          const haystack = [
            setting.name,
            setting.rawName,
            setting.hint,
            setting.key,
            setting.moduleId,
            mod.title,
            mod.shortName,
            choicesText
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          if (!tokens.every((token) => haystack.includes(token))) {
            continue;
          }
        }

        results.push({
          ...setting,
          isMenu: false,
          moduleTitle: mod.title || mod.id,
          moduleShortName: mod.shortName || mod.title || mod.id,
          moduleCategory: mod.category || "tools-perf",
          moduleAccent: mod.accent || "#38bdf8"
        });
      }

      for (const menu of menus) {
        if (tokens.length > 0) {
          const haystack = [
            menu.name,
            menu.label,
            menu.hint,
            menu.key,
            menu.moduleId,
            mod.title,
            mod.shortName
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!tokens.every((token) => haystack.includes(token))) {
            continue;
          }
        }

        results.push({
          ...menu,
          isMenu: true,
          moduleTitle: mod.title || mod.id,
          moduleShortName: mod.shortName || mod.title || mod.id,
          moduleCategory: mod.category || "tools-perf",
          moduleAccent: mod.accent || "#38bdf8"
        });
      }
    }

    return results;
  }

  /**
   * Write a single module setting via native `game.settings.set`.
   */
  async setSettingValue(moduleId, key, rawValue) {
    const id = String(moduleId || "").trim();
    const settingKey = String(key || "").trim();
    const g = this._game();

    if (!g?.settings?.set) {
      return { ok: false, moduleId: id, key: settingKey, error: "Foundry settings API unavailable." };
    }

    const config = this._getRegisteredSettingConfig(id, settingKey);
    if (!config) {
      return {
        ok: false,
        moduleId: id,
        key: settingKey,
        error: `Unregistered setting: ${id}.${settingKey}`
      };
    }

    const scope = config.scope || "world";
    if (scope === "world" && !this._isGM()) {
      return {
        ok: false,
        moduleId: id,
        key: settingKey,
        error: "GM permission required to modify world settings."
      };
    }

    const previousValue = this._readSettingSafe(id, settingKey, config.default);
    const coerced = coerceSettingValue(config, rawValue);

    try {
      await g.settings.set(id, settingKey, coerced);
      return {
        ok: true,
        moduleId: id,
        key: settingKey,
        scope,
        previousValue,
        value: coerced,
        requiresReload: Boolean(config.requiresReload)
      };
    } catch (err) {
      return {
        ok: false,
        moduleId: id,
        key: settingKey,
        scope,
        previousValue,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  /**
   * Open a registered Foundry SettingsMenu application for a sibling module.
   */
  openSettingMenu(moduleId, menuKey) {
    const id = String(moduleId || "").trim();
    const key = String(menuKey || "").trim();
    const g = this._game();
    const menusMap = g?.settings?.menus;
    if (!menusMap) {
      return { ok: false, error: "Foundry settings menus unavailable." };
    }

    const fullKey = `${id}.${key}`;
    const menu = typeof menusMap.get === "function" ? menusMap.get(fullKey) : menusMap[fullKey];
    if (!menu?.type) {
      return { ok: false, error: `Settings menu not found: ${fullKey}` };
    }
    if (menu.restricted && !this._isGM()) {
      return { ok: false, error: "GM permission required to open this menu." };
    }

    try {
      const MenuClass = menu.type;
      const app = new MenuClass();
      if (typeof app.render === "function") {
        try {
          app.render({ force: true });
        } catch {
          app.render(true);
        }
      }
      return { ok: true, fullKey, app };
    } catch (err) {
      return {
        ok: false,
        fullKey,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  _collectCurrentSnapshot(modules, { includeHidden = true, includeSensitive = false } = {}) {
    const byModule = {};
    const flatConfigs = new Map();

    for (const mod of modules) {
      if (!mod?.id) continue;
      const { settings } = this.listModuleSettings(mod.id, { includeHidden });
      const modMap = {};
      for (const item of settings) {
        if (!includeSensitive && item.sensitive) continue;
        modMap[item.key] = {
          value: item.value,
          scope: item.scope,
          sensitive: item.sensitive,
          name: item.name,
          hint: item.hint
        };
        flatConfigs.set(item.fullKey, item);
      }
      byModule[mod.id] = {
        version: mod.version || "0.0.0",
        installed: mod.installed !== false,
        active: Boolean(mod.active),
        settings: modMap
      };
    }

    return { byModule, flatConfigs };
  }

  /**
   * Apply one of the 3 standard ecosystem quality presets ("eco" | "balanced" | "ultra")
   * across all active discovered NYA modules.
   */
  async applyQualityPreset(presetId, modules = null, options = {}) {
    const normalizedId = String(presetId || "").trim().toLowerCase();
    const preset = QUALITY_PRESETS[normalizedId];
    if (!preset) {
      return {
        ok: false,
        presetId: normalizedId,
        error: `Unknown quality preset: ${presetId}. Expected eco, balanced, or ultra.`,
        applied: [],
        appliedCount: 0,
        changedCount: 0,
        skipped: [],
        failed: []
      };
    }

    const targetModules = (Array.isArray(modules) ? modules : this._getModules()).filter(
      (m) => m && m.id && m.active !== false
    );
    const includeWorld = options.includeWorld !== undefined ? Boolean(options.includeWorld) : this._isGM();
    const isDryRun = Boolean(options.dryRun);

    const currentSettingsByModule = {};
    for (const mod of targetModules) {
      const { settings } = this.listModuleSettings(mod.id, { includeHidden: true });
      const entry = {};
      for (const s of settings) {
        entry[s.key] = {
          value: s.value,
          scope: s.scope
        };
      }
      currentSettingsByModule[mod.id] = entry;
    }

    const plan = computeQualityPresetPlan(
      normalizedId,
      targetModules,
      currentSettingsByModule,
      {
        isGM: includeWorld,
        includeInactive: false,
        onlyRegistered: true
      }
    );

    if (!plan.ok) {
      return {
        ok: false,
        presetId: normalizedId,
        error: plan.error,
        applied: [],
        appliedCount: 0,
        changedCount: 0,
        skipped: [],
        failed: []
      };
    }

    const applied = [];
    const skipped = [...(plan.skipped || []), ...(plan.unchanged || []).map((u) => ({ ...u, reason: "unchanged" }))];
    const failed = [];
    let requiresReload = false;

    for (const change of plan.changes || []) {
      const modId = change.moduleId;
      const key = change.key;
      const nextValue = change.after;

      const config = this._getRegisteredSettingConfig(modId, key);
      if (!config) {
        skipped.push({ moduleId: modId, key, reason: "setting-not-registered" });
        continue;
      }

      const scope = config.scope || change.scope || "client";
      if (scope === "world" && !includeWorld) {
        skipped.push({ moduleId: modId, key, scope, reason: "gm-only-world-setting" });
        continue;
      }

      const currentValue = this._readSettingSafe(modId, key, config.default);
      const coerced = coerceSettingValue(config, nextValue);
      if (Object.is(currentValue, coerced)) {
        skipped.push({ moduleId: modId, key, scope, reason: "unchanged", value: currentValue });
        continue;
      }

      if (isDryRun) {
        applied.push({ moduleId: modId, key, scope, previousValue: currentValue, value: coerced });
        continue;
      }

      const writeRes = await this.setSettingValue(modId, key, coerced);
      if (writeRes.ok) {
        if (writeRes.requiresReload) requiresReload = true;
        applied.push({
          moduleId: modId,
          key,
          scope,
          previousValue: writeRes.previousValue,
          value: writeRes.value
        });
      } else {
        failed.push({
          moduleId: modId,
          key,
          scope,
          error: writeRes.error
        });
      }
    }

    if (!isDryRun) {
      await writeHubSetting(SETTINGS_KEYS.ACTIVE_QUALITY_PRESET, normalizedId, this._game());
      try {
        this._hooks()?.callAll?.(HOOK_NAMES.PRESET_APPLIED, {
          presetId: normalizedId,
          level: preset.level,
          appliedCount: applied.length,
          skippedCount: skipped.length,
          failedCount: failed.length,
          requiresReload
        });
      } catch (err) {
        console.warn(`[${MODULE_ID}] Error firing ${HOOK_NAMES.PRESET_APPLIED}`, err);
      }
    }

    return {
      ok: failed.length === 0,
      dryRun: isDryRun,
      presetId: normalizedId,
      level: preset.level,
      preset,
      plan,
      applied,
      appliedCount: applied.length,
      changedCount: applied.length,
      skipped,
      failed,
      requiresReload
    };
  }

  /**
   * Export a sanitized campaign configuration snapshot object (or JSON string)
   * across all discovered NYA modules.
   */
  exportEcosystemProfile(modules = null, options = {}) {
    const g = this._game();
    const targetModules = Array.isArray(modules) ? modules : this._getModules();
    const includeSensitive = Boolean(options.includeSensitive);
    const { byModule } = this._collectCurrentSnapshot(targetModules, {
      includeHidden: true,
      includeSensitive
    });

    const hubVersion = g?.modules?.get?.(MODULE_ID)?.version || "1.0.1";
    const activeQualityPreset = readHubSetting(SETTINGS_KEYS.ACTIVE_QUALITY_PRESET, g) || "balanced";

    return encodeEcosystemProfile(
      {
        modules: byModule,
        worldName: options.includeWorldName ? g?.world?.title || g?.world?.id || "" : "",
        systemId: g?.system?.id || "",
        foundryVersion: g?.version || "",
        activeQualityPreset
      },
      {
        includeWorldSettings: options.includeWorldSettings !== false,
        includeClientSettings: options.includeClientSettings !== false,
        excludeSensitive: !includeSensitive,
        hubVersion,
        note: options.note || "",
        stringify: Boolean(options.stringify),
        pretty: options.pretty !== false
      }
    );
  }

  /**
   * Parse, diff, and optionally apply an imported ecosystem configuration snapshot.
   */
  async importEcosystemProfile(jsonOrObj, modules = null, options = {}) {
    const dryRun = Boolean(options.dryRun);
    const isGM = this._isGM();
    const allowedScopes = Array.isArray(options.scopes) ? new Set(options.scopes) : null;
    const includeWorld =
      allowedScopes !== null
        ? allowedScopes.has("world") && isGM
        : options.includeWorld !== undefined
          ? Boolean(options.includeWorld) && isGM
          : isGM;
    const includeClient =
      allowedScopes !== null
        ? allowedScopes.has("client")
        : options.includeClient !== undefined
          ? Boolean(options.includeClient)
          : true;

    const parsed = parseEcosystemProfile(jsonOrObj);
    if (!parsed.ok) {
      return {
        ok: false,
        dryRun,
        error: parsed.error || "Invalid ecosystem profile payload.",
        warnings: parsed.warnings || [],
        changes: [],
        unchanged: [],
        skipped: [],
        missingModules: [],
        applied: [],
        appliedCount: 0,
        changedCount: 0,
        failed: []
      };
    }

    const targetModules = Array.isArray(modules) ? modules : this._getModules();
    const { byModule } = this._collectCurrentSnapshot(targetModules, {
      includeHidden: true,
      includeSensitive: false
    });

    const diff = diffEcosystemProfile(
      parsed,
      {
        installedModuleIds: targetModules.map((m) => m.id),
        modules: byModule
      },
      { isGM: includeWorld }
    );

    if (!diff.ok) {
      return {
        ok: false,
        dryRun,
        error: diff.error || "Unable to compute profile diff.",
        warnings: diff.warnings || [],
        changes: [],
        unchanged: [],
        skipped: [],
        missingModules: [],
        applied: [],
        appliedCount: 0,
        changedCount: 0,
        failed: []
      };
    }

    const applied = [];
    const failed = [];
    const rows = [];
    const missingModuleSet = new Set();
    let requiresReload = false;

    for (const ch of diff.changes) {
      const scope = ch.scope || "world";
      const scopeBlocked =
        (scope === "world" && !includeWorld) || (scope === "client" && !includeClient);

      const row = {
        moduleId: ch.moduleId,
        key: ch.key,
        scope,
        before: ch.before,
        after: ch.after,
        currentValue: ch.before,
        nextValue: ch.after,
        status: scopeBlocked ? "skipped" : "changed",
        reason: scopeBlocked ? "scope-filtered" : ""
      };
      rows.push(row);

      if (scopeBlocked) continue;

      if (!dryRun) {
        const writeRes = await this.setSettingValue(ch.moduleId, ch.key, ch.after);
        if (writeRes.ok) {
          if (writeRes.requiresReload) requiresReload = true;
          applied.push({
            ...row,
            previousValue: writeRes.previousValue,
            value: writeRes.value
          });
        } else {
          failed.push({
            ...row,
            error: writeRes.error
          });
        }
      }
    }

    for (const un of diff.unchanged) {
      rows.push({
        moduleId: un.moduleId,
        key: un.key,
        scope: un.scope || "client",
        before: un.value,
        after: un.value,
        currentValue: un.value,
        nextValue: un.value,
        status: "unchanged",
        reason: ""
      });
    }

    for (const sk of diff.skipped) {
      if (sk.reason === "module-not-installed") {
        missingModuleSet.add(sk.moduleId);
      }
      rows.push({
        moduleId: sk.moduleId,
        key: sk.key,
        scope: sk.scope || "world",
        before: sk.before,
        after: sk.after,
        currentValue: sk.before,
        nextValue: sk.after,
        status: sk.reason === "module-not-installed" ? "missing-module" : "skipped",
        reason: sk.reason || "skipped"
      });
    }

    const changedRows = rows.filter((r) => r.status === "changed");
    const unchangedRows = rows.filter((r) => r.status === "unchanged");
    const skippedRows = rows.filter((r) => r.status === "skipped" || r.status === "missing-module");

    return {
      ok: failed.length === 0,
      dryRun,
      profile: parsed.profile,
      warnings: diff.warnings || [],
      diff,
      changes: rows,
      updated: changedRows,
      unchanged: unchangedRows,
      skipped: skippedRows,
      missingModules: Array.from(missingModuleSet),
      summary: {
        changed: changedRows.length,
        unchanged: unchangedRows.length,
        skipped: skippedRows.length,
        changeCount: changedRows.length,
        unchangedCount: unchangedRows.length,
        skippedCount: skippedRows.length
      },
      changedCount: changedRows.length,
      unchangedCount: unchangedRows.length,
      skippedCount: skippedRows.length,
      applied,
      appliedCount: applied.length,
      failed,
      requiresReload
    };
  }
}

export function createSettingsBridge(options) {
  return new SettingsBridge(options);
}
