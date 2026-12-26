/**
 * NYAHR Hub — Runtime Ecosystem Registry Service
 *
 * Maintains the live discovered NYA ecosystem module directory, supports
 * runtime hot-registration (`registerModule` / `unregisterModule` /
 * `nyahrHub.register` hook), user custom-managed module IDs, and safe
 * quick-action invocation across all 3 discovery tiers.
 */

import {
  HOOK_NAMES,
  KNOWN_FAMILY_IDS,
  MODULE_ID
} from "../constants.js";
import { discoverEcosystemModules } from "../engine/index.js";

function localizeMaybe(gameRef, value) {
  if (typeof value !== "string" || !value) return "";
  try {
    if (gameRef?.i18n?.has?.(value)) {
      return gameRef.i18n.localize(value);
    }
    const localized = gameRef?.i18n?.localize?.(value);
    if (localized && localized !== value) return localized;
  } catch {
    /* fallback to raw string */
  }
  return value;
}

/**
 * Collect Foundry registered settings grouped by module namespace so
 * discovery-engine can compute `settingCount` and infer quality settings.
 *
 * @param {any} gameRef
 * @returns {Map<string, Array<Record<string, any>>>}
 */
export function collectSettingsByModule(gameRef) {
  const byModule = new Map();
  const settingsMap = gameRef?.settings?.settings;
  if (!settingsMap) return byModule;

  const entries =
    typeof settingsMap.entries === "function"
      ? Array.from(settingsMap.entries())
      : Object.entries(settingsMap);

  for (const [fullKey, config] of entries) {
    if (!config || typeof config !== "object") continue;
    const dotIndex = String(fullKey).indexOf(".");
    const namespace =
      config.namespace || (dotIndex > 0 ? String(fullKey).slice(0, dotIndex) : "");
    const key = config.key || (dotIndex > 0 ? String(fullKey).slice(dotIndex + 1) : String(fullKey));
    if (!namespace || !key) continue;

    let list = byModule.get(namespace);
    if (!list) {
      list = [];
      byModule.set(namespace, list);
    }

    list.push({
      fullKey: `${namespace}.${key}`,
      namespace,
      key,
      name: localizeMaybe(gameRef, config.name || key),
      hint: localizeMaybe(gameRef, config.hint || ""),
      scope: config.scope || "world",
      config: config.config !== false,
      type: config.type,
      choices: config.choices || null,
      range: config.range || null,
      default: config.default
    });
  }

  return byModule;
}

function resolveNestedMethod(rootObj, methodPath) {
  if (!rootObj || typeof methodPath !== "string" || !methodPath.trim()) {
    return { parent: null, fn: null };
  }
  const parts = methodPath.trim().split(".");
  let parent = rootObj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!parent || (typeof parent !== "object" && typeof parent !== "function")) {
      return { parent: null, fn: null };
    }
    parent = parent[parts[i]];
  }
  const leaf = parts[parts.length - 1];
  const fn = parent?.[leaf];
  if (typeof fn !== "function") {
    return { parent: null, fn: null };
  }
  return { parent, fn };
}

export class RegistryService {
  constructor({
    gameRef = null,
    hooksRef = null,
    getCustomManagedIds = () => [],
    setCustomManagedIds = null,
    knownFamilyIds = KNOWN_FAMILY_IDS
  } = {}) {
    this._gameRef = gameRef;
    this._hooksRef = hooksRef;
    this._getCustomManagedIds = getCustomManagedIds;
    this._setCustomManagedIds = setCustomManagedIds;
    this._knownFamilyIds = knownFamilyIds;

    this._explicitRegistrations = new Map();
    this._modules = [];
    this._modulesById = new Map();
    this._listeners = new Set();
    this._lastRefreshAt = 0;
  }

  _game() {
    return this._gameRef || globalThis.game;
  }

  _hooks() {
    return this._hooksRef || globalThis.Hooks;
  }

  _emitUpdated() {
    const snapshot = this.getModules();
    for (const listener of this._listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.warn(`[${MODULE_ID}] Registry listener error`, err);
      }
    }
    try {
      this._hooks()?.callAll?.(HOOK_NAMES.UPDATED, snapshot);
    } catch (err) {
      console.warn(`[${MODULE_ID}] Error firing ${HOOK_NAMES.UPDATED}`, err);
    }
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  /**
   * Re-run 3-tier ecosystem discovery across installed modules, explicit runtime
   * registrations, custom managed IDs, and Foundry registered settings metadata.
   */
  refresh() {
    const gameRef = this._game();
    const settingsByModule = collectSettingsByModule(gameRef);
    const customManagedIds = this._getCustomManagedIds?.() || [];

    const discovered = discoverEcosystemModules({
      modules: gameRef?.modules || [],
      explicitRegistrations: this._explicitRegistrations,
      customManagedIds,
      settingsByModule,
      knownFamilyIds: this._knownFamilyIds,
      includeInactive: true
    });

    this._modules = discovered;
    this._modulesById = new Map(discovered.map((entry) => [entry.id, entry]));
    this._lastRefreshAt = Date.now();
    return this.getModules();
  }

  /**
   * Tier 1 runtime registration API for sibling and future NYA modules.
   * Safe to invoke during `nyahrHub.register` or dynamically at any time after `ready`.
   *
   * @param {Record<string, any>} descriptor
   */
  registerModule(descriptor) {
    if (!descriptor || typeof descriptor !== "object") {
      throw new TypeError(`[${MODULE_ID}] registerModule requires a module descriptor object.`);
    }
    const id = String(descriptor.id || descriptor.moduleId || "").trim();
    if (!id) {
      throw new TypeError(`[${MODULE_ID}] registerModule requires a non-empty 'id' or 'moduleId'.`);
    }

    const normalizedActions = Array.isArray(descriptor.actions)
      ? descriptor.actions.map((action) => {
          if (!action || typeof action !== "object") return action;
          if (typeof action.handler !== "function" && typeof action.callback === "function") {
            return { ...action, handler: action.callback };
          }
          return { ...action };
        })
      : descriptor.actions;

    const stored = {
      ...descriptor,
      id,
      actions: normalizedActions
    };

    this._explicitRegistrations.set(id, stored);
    this.refresh();
    this._emitUpdated();
    return this.getModule(id);
  }

  /**
   * Remove a Tier 1 runtime registration.
   * If the module is still installed and matches Tier 2/3, it naturally falls back.
   *
   * @param {string} moduleId
   * @returns {boolean}
   */
  unregisterModule(moduleId) {
    const id = String(moduleId || "").trim();
    if (!id || !this._explicitRegistrations.has(id)) {
      return false;
    }
    this._explicitRegistrations.delete(id);
    this.refresh();
    this._emitUpdated();
    return true;
  }

  async addCustomManagedModule(moduleId) {
    const id = String(moduleId || "").trim();
    if (!id) return { ok: false, error: "Module ID cannot be empty." };

    const current = Array.from(new Set((this._getCustomManagedIds?.() || []).map((v) => String(v).trim()).filter(Boolean)));
    if (!current.includes(id)) {
      current.push(id);
      if (typeof this._setCustomManagedIds === "function") {
        const res = await this._setCustomManagedIds(current);
        if (res && res.ok === false) {
          return { ok: false, error: res.reason || "Unable to persist custom managed module ID." };
        }
      }
    }
    this.refresh();
    this._emitUpdated();
    return { ok: true, id, module: this.getModule(id) };
  }

  async removeCustomManagedModule(moduleId) {
    const id = String(moduleId || "").trim();
    if (!id) return { ok: false, error: "Module ID cannot be empty." };

    const current = (this._getCustomManagedIds?.() || []).map((v) => String(v).trim()).filter(Boolean);
    const next = current.filter((entry) => entry !== id);
    if (next.length !== current.length && typeof this._setCustomManagedIds === "function") {
      const res = await this._setCustomManagedIds(next);
      if (res && res.ok === false) {
        return { ok: false, error: res.reason || "Unable to persist custom managed module list." };
      }
    }
    this.refresh();
    this._emitUpdated();
    return { ok: true, id };
  }

  _cloneModuleRecord(entry) {
    return {
      ...entry,
      hasHealthCheck: Boolean(entry.hasMcpHealthCheck),
      supportsHealthCheck: Boolean(entry.hasMcpHealthCheck),
      isCustom: entry.discoverySource === "custom",
      docsUrl: entry.readme || entry.url || "",
      actions: Array.isArray(entry.actions) ? entry.actions.map((a) => ({ ...a })) : [],
      qualitySettings: Array.isArray(entry.qualitySettings) ? entry.qualitySettings.map((q) => ({ ...q })) : [],
      sceneControlToolNames: [...(entry.sceneControlToolNames || [])],
      missingDependencies: [...(entry.missingDependencies || [])],
      optionalDependencies: [...(entry.optionalDependencies || [])]
    };
  }

  getModules() {
    if (this._lastRefreshAt === 0) {
      this.refresh();
    }
    return this._modules.map((entry) => this._cloneModuleRecord(entry));
  }

  getModule(moduleId) {
    if (this._lastRefreshAt === 0) {
      this.refresh();
    }
    const found = this._modulesById.get(String(moduleId || "").trim());
    return found ? this._cloneModuleRecord(found) : null;
  }

  getExplicitDescriptor(moduleId) {
    return this._explicitRegistrations.get(String(moduleId || "").trim()) || null;
  }

  getModuleApi(moduleId) {
    const id = String(moduleId || "").trim();
    const gameRef = this._game();
    const installedMod = gameRef?.modules?.get?.(id);
    if (installedMod?.api) return installedMod.api;
    const explicit = this._explicitRegistrations.get(id);
    if (explicit?.api) return explicit.api;
    return null;
  }

  getDeclaredSceneControlToolNames() {
    if (this._lastRefreshAt === 0) {
      this.refresh();
    }
    const names = new Set();
    for (const mod of this._modules) {
      for (const toolName of mod.sceneControlToolNames || []) {
        if (toolName) names.add(toolName);
      }
    }
    return names;
  }

  getDeclaredConflictRules() {
    if (this._lastRefreshAt === 0) {
      this.refresh();
    }
    const rules = [];
    for (const mod of this._modules) {
      if (Array.isArray(mod.conflictRules) && mod.conflictRules.length > 0) {
        rules.push(...mod.conflictRules);
      }
    }
    return rules;
  }

  getStats() {
    if (this._lastRefreshAt === 0) {
      this.refresh();
    }
    let active = 0;
    let inactive = 0;
    let missingDeps = 0;
    for (const mod of this._modules) {
      if (mod.active) active++;
      else inactive++;
      if (mod.missingDependencies?.length > 0) missingDeps++;
    }
    return {
      total: this._modules.length,
      active,
      inactive,
      missingDeps,
      explicitCount: this._explicitRegistrations.size,
      lastRefreshAt: this._lastRefreshAt
    };
  }

  /**
   * Safely invoke a quick-launch action declared or sniffed for a discovered module.
   *
   * @param {string} moduleId
   * @param {string} actionId
   */
  async invokeAction(moduleId, actionId) {
    const id = String(moduleId || "").trim();
    const modRecord = this._modulesById.get(id) || this.getModule(id);
    if (!modRecord) {
      return { ok: false, moduleId: id, actionId, error: `Module not discovered: ${id}` };
    }
    if (!modRecord.active) {
      return { ok: false, moduleId: id, actionId, error: `Module is not active: ${id}` };
    }

    const action = (modRecord.actions || []).find(
      (item) => item.id === actionId || item.apiMethod === actionId
    );
    if (!action) {
      return { ok: false, moduleId: id, actionId, error: `Action not found: ${actionId}` };
    }

    const gameRef = this._game();
    if (action.gmOnly && gameRef?.user && !gameRef.user.isGM) {
      return { ok: false, moduleId: id, actionId, error: "GM permission required for this action." };
    }

    const args = Array.isArray(action.args) ? action.args : [];

    try {
      if (typeof action.handler === "function") {
        const result = await action.handler(...args);
        return { ok: true, moduleId: id, actionId: action.id, result };
      }
      if (typeof action.callback === "function") {
        const result = await action.callback(...args);
        return { ok: true, moduleId: id, actionId: action.id, result };
      }
      if (action.apiMethod) {
        const apiObj = this.getModuleApi(id);
        const { parent, fn } = resolveNestedMethod(apiObj, action.apiMethod);
        if (!fn) {
          return {
            ok: false,
            moduleId: id,
            actionId: action.id,
            error: `API method unavailable: ${id}.api.${action.apiMethod}`
          };
        }
        const result = await fn.apply(parent, args);
        return { ok: true, moduleId: id, actionId: action.id, result };
      }
      return { ok: false, moduleId: id, actionId: action.id, error: "Action has no executable handler or apiMethod." };
    } catch (err) {
      return {
        ok: false,
        moduleId: id,
        actionId: action.id,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }
}

export function createRegistryService(options) {
  return new RegistryService(options);
}
