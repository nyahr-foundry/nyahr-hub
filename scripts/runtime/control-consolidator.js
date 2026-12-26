/**
 * NYAHR Hub — Reversible Scene Controls Consolidator (Foundry v14 Object-Map & v13 Array Safe)
 *
 * Registers Hub's native scene control button (`nyahr-hub-open`) in normal mode.
 * When `nyahr-hub.consolidateSceneControls` is enabled, sweeps recognized NYA ecosystem
 * scene control buttons into a single `nyahr-hub-toolbox` launcher without mutating
 * any sibling module's internal logic. Disabling immediately restores native layout.
 */

import {
  MODULE_ID,
  HUB_TOOL_NAME,
  TOOLBOX_CONTROL_NAME
} from "../constants.js";

const MAX_AUTO_RESWEEPS = 4;

const KNOWN_LEGACY_TOOL_KEYS = new Set([
  "clusterInitiative",
  "nyahrTacticalTerrain",
  HUB_TOOL_NAME
]);

const EXACT_TOOL_ORDER = Object.freeze({
  [HUB_TOOL_NAME]: 5,
  "nyahr-holo-minimap": 10,
  "nyahr-holo-sandtable": 11,
  "nyahr-holo-director": 12,
  "nyahr-mkt-flea": 15,
  "nyahr-mkt-quicksell": 16,
  "nyahr-mkt-gm-config": 17,
  "nyahr-shields-deploy": 30,
  "nyahr-shields-manager": 31,
  "nyahr-shields-clear-all": 32,
  "nyahr-spell-walls-manager": 36,
  "nyahr-stratagems-callin": 40,
  "nyahr-stratagems-gm-manager": 41,
  "nyahr-stratagems-deployable-config": 42,
  "nyahr-stratagems-clear": 43,
  "nyahr-terrain-palette": 50,
  "nyahr-terrain-manager": 51,
  "nyahr-terrain-clear": 52,
  "clusterInitiative": 60
});

const PREFIX_ORDER_BUCKETS = Object.freeze([
  ["nyahr-hub-", 6],
  ["nyahr-holo-", 13],
  ["nyahr-mkt-", 18],
  ["nyahr-armory-", 19],
  ["nyahr-inv-", 20],
  ["nyahr-loot-", 22],
  ["nyahr-rations-", 25],
  ["nyahr-survival-", 26],
  ["nyahr-trauma-", 27],
  ["nyahr-med-", 28],
  ["nyahr-shields-", 33],
  ["nyahr-arcane-", 35],
  ["nyahr-spell-walls-", 37],
  ["nyahr-focus-", 38],
  ["nyahr-stratagems-", 44],
  ["nyahr-gear-", 46],
  ["nyahr-crew-", 48],
  ["nyahr-terrain-", 53],
  ["nyahr-rts-", 56],
  ["nyahr-auto-resolve-", 58],
  ["nyahr-ai-", 62],
  ["nyahr-tactical-ai-", 63],
  ["nyahr-netrunner-", 70],
  ["nyahr-hack-", 71],
  ["nyahr-patrol-", 74],
  ["nyahr-cond-", 80],
  ["nyahr-condition-", 81],
  ["nyahr-", 90],
  ["nyahr_", 90]
]);

function localizeLabel(gameRef, key, fallback) {
  try {
    if (gameRef?.i18n?.has?.(key)) {
      return gameRef.i18n.localize(key);
    }
    const localized = gameRef?.i18n?.localize?.(key);
    if (localized && localized !== key) return localized;
  } catch {
    /* fallback */
  }
  return fallback;
}

function getToolOrder(toolKey, fallbackIndex = 0) {
  const key = String(toolKey || "");
  if (Object.prototype.hasOwnProperty.call(EXACT_TOOL_ORDER, key)) {
    return EXACT_TOOL_ORDER[key];
  }
  const low = key.toLowerCase();
  for (const [prefix, base] of PREFIX_ORDER_BUCKETS) {
    if (low.startsWith(prefix)) {
      return base + fallbackIndex * 0.01;
    }
  }
  return 85 + fallbackIndex * 0.01;
}

function inferToolGroupLabel(toolKey, sourceControlId) {
  const key = String(toolKey || "").toLowerCase();
  if (key.startsWith("nyahr-hub")) return "NYAHR Hub";
  if (key.startsWith("nyahr-holo")) return "Holo Map & Sandtable";
  if (key.startsWith("nyahr-mkt") || key.startsWith("nyahr-armory") || key.startsWith("nyahr-inv") || key.startsWith("nyahr-loot")) {
    return "Economy & Armory";
  }
  if (key.startsWith("nyahr-shields") || key.startsWith("nyahr-arcane") || key.startsWith("nyahr-spell-walls") || key.startsWith("nyahr-focus")) {
    return "Arcane & Defense";
  }
  if (key.startsWith("nyahr-stratagems") || key.startsWith("nyahr-gear") || key.startsWith("nyahr-crew")) {
    return "Stratagems & Heavy Gear";
  }
  if (key.startsWith("nyahr-terrain") || key.startsWith("nyahr-rts") || key.startsWith("nyahr-auto-resolve")) {
    return "Terrain & Command";
  }
  if (key === "clusterinitiative" || key.startsWith("nyahr-ai") || key.startsWith("nyahr-tactical-ai") || key.startsWith("nyahr-patrol")) {
    return "Combat & AI";
  }
  if (key.startsWith("nyahr-netrunner") || key.startsWith("nyahr-hack") || key.startsWith("nyahr-cond")) {
    return "Tactical Systems";
  }
  return sourceControlId ? `Scene: ${sourceControlId}` : "NYA Tools";
}

function resolveAnchorElement(event) {
  if (!event) return null;
  if (typeof globalThis.HTMLElement !== "undefined" && event instanceof globalThis.HTMLElement) {
    return event;
  }
  const target = event.currentTarget || event.target || null;
  if (target && typeof target.getBoundingClientRect === "function") {
    return target;
  }
  if (typeof globalThis.document !== "undefined") {
    return (
      globalThis.document.querySelector(`[data-tool="${TOOLBOX_CONTROL_NAME}"]`) ||
      globalThis.document.querySelector(`[data-control="${TOOLBOX_CONTROL_NAME}"]`) ||
      globalThis.document.querySelector("#scene-controls")
    );
  }
  return null;
}

/**
 * Pure predicate checking whether a scene control tool belongs to the NYA ecosystem.
 * Never sweeps non-button / non-toggle native canvas drawing tools unless explicitly opted in.
 *
 * @param {string} toolKey
 * @param {Record<string, any>} tool
 * @param {Set<string>|string[]|null} [declaredToolNames]
 * @returns {boolean}
 */
export function isRecognizedNyahrTool(toolKey, tool, declaredToolNames = null) {
  if (!tool || typeof tool !== "object") return false;
  if (tool.visible === false) return false;
  if (tool.nyahrCommand === false || tool.nyahrHubConsolidate === false) return false;

  const key = String(toolKey || tool.name || "");
  const name = String(tool.name || toolKey || "");
  if (key === TOOLBOX_CONTROL_NAME || name === TOOLBOX_CONTROL_NAME) return false;

  const isExplicit = tool.nyahrCommand === true || tool.nyahrHubConsolidate === true;
  if (isExplicit) return true;

  const declaredSet =
    declaredToolNames instanceof Set
      ? declaredToolNames
      : Array.isArray(declaredToolNames)
        ? new Set(declaredToolNames)
        : null;

  if (declaredSet && (declaredSet.has(key) || declaredSet.has(name))) {
    return true;
  }

  if (!tool.button && !tool.toggle) return false;

  if (KNOWN_LEGACY_TOOL_KEYS.has(key) || KNOWN_LEGACY_TOOL_KEYS.has(name)) return true;
  if (/^nyahr[-_]/i.test(key) || /^nyahr[-_]/i.test(name)) return true;

  const title = String(tool.title || "");
  if (/\bnyahr\b|【NYA/i.test(title)) return true;

  return false;
}

function getControlGroups(controls) {
  if (!controls || typeof controls !== "object") return [];
  if (Array.isArray(controls)) {
    const groups = [];
    for (let i = 0; i < controls.length; i++) {
      const group = controls[i];
      if (!group || typeof group !== "object") continue;
      groups.push({ id: String(group.name || `group-${i}`), group, containerIndex: i });
    }
    return groups;
  }
  return Object.entries(controls)
    .filter(([, group]) => group && typeof group === "object")
    .map(([id, group]) => ({ id, group, containerIndex: -1 }));
}

function findPrimaryTokenGroup(controls) {
  const groups = getControlGroups(controls);
  if (groups.length === 0) return null;
  return (
    groups.find((entry) => entry.id === "tokens" || entry.group.name === "tokens") ||
    groups.find((entry) => entry.id === "token" || entry.group.name === "token") ||
    groups[0]
  );
}

function ensureToolsContainer(group, preferArray) {
  if (!group.tools || typeof group.tools !== "object") {
    group.tools = preferArray ? [] : {};
  }
  return group.tools;
}

function upsertToolInGroup(group, tool, preferArray = false) {
  const tools = ensureToolsContainer(group, preferArray);
  if (Array.isArray(tools)) {
    const idx = tools.findIndex((t) => t && t.name === tool.name);
    if (idx >= 0) {
      tools[idx] = tool;
    } else {
      tools.push(tool);
    }
  } else {
    tools[tool.name] = tool;
  }
}

function removeToolFromGroup(group, toolName) {
  if (!group?.tools || typeof group.tools !== "object") return false;
  if (Array.isArray(group.tools)) {
    const idx = group.tools.findIndex((t) => t && t.name === toolName);
    if (idx >= 0) {
      group.tools.splice(idx, 1);
      return true;
    }
    return false;
  }
  if (Object.prototype.hasOwnProperty.call(group.tools, toolName)) {
    delete group.tools[toolName];
    return true;
  }
  return false;
}

function buildActionTool(def, handler, gameRef) {
  const needsLegacyOnClick = Number(gameRef?.release?.generation ?? 14) < 13;
  const tool = {
    ...def,
    button: true,
    onChange: handler
  };
  if (needsLegacyOnClick) {
    tool.onClick = handler;
  }
  return tool;
}

function normalizeCollectedEntry(toolId, rawTool, sourceControlId, order, gameRef) {
  const rawTitle = String(rawTool.title || rawTool.name || toolId);
  return {
    id: toolId,
    name: String(rawTool.name || toolId),
    title: localizeLabel(gameRef, rawTitle, rawTitle),
    icon: String(rawTool.icon || "fa-solid fa-cube"),
    sourceControl: sourceControlId,
    group: inferToolGroupLabel(toolId, sourceControlId),
    order,
    toggle: Boolean(rawTool.toggle),
    active: Boolean(rawTool.active),
    button: Boolean(rawTool.button || !rawTool.toggle),
    toolRef: rawTool
  };
}

/**
 * Pure transformer for Foundry v14 object-map AND v13 array SceneControls.
 *
 * - When `consolidateEnabled` is false: ensures Hub's `nyahr-hub-open` button is registered
 *   and passively indexes recognized NYA tools without removing or mutating them.
 * - When `consolidateEnabled` is true: sweeps recognized NYA tools into a structured toolbox
 *   collection and inserts the single `nyahr-hub-toolbox` launcher button.
 *
 * @param {Record<string, any> | Array<Record<string, any>>} controls
 * @param {object} [options]
 */
export function processSceneControls(controls, options = {}) {
  const {
    consolidateEnabled = false,
    declaredToolNames = null,
    onOpenHub = null,
    onToggleToolbox = null,
    gameRef = globalThis.game
  } = options;

  const isArrayControls = Array.isArray(controls);
  const emptyResult = {
    active: false,
    mode: "native",
    format: isArrayControls ? "v13-array" : "v14-object",
    sweptCount: 0,
    tools: [],
    sources: {},
    removedEntries: [],
    hubToolRegistered: false,
    targetGroupId: null
  };

  if (!controls || typeof controls !== "object") {
    return emptyResult;
  }

  const tokenGroupEntry = findPrimaryTokenGroup(controls);
  if (!tokenGroupEntry) {
    return emptyResult;
  }

  const hubTool = buildActionTool(
    {
      name: HUB_TOOL_NAME,
      title: localizeLabel(gameRef, "NYAHR_HUB.Controls.OpenHubTool", "NYA Hub (Alt+Shift+N)"),
      icon: "fa-solid fa-cubes-stacked",
      visible: true,
      order: 5
    },
    () => {
      onOpenHub?.("deck");
    },
    gameRef
  );

  // Native mode: register Hub's own button and leave all sibling controls intact
  if (!consolidateEnabled) {
    removeToolFromGroup(tokenGroupEntry.group, TOOLBOX_CONTROL_NAME);
    upsertToolInGroup(tokenGroupEntry.group, hubTool, isArrayControls);

    // Passive scan (read-only) so Quick Launcher preview can still inspect available tools
    const passiveTools = [];
    const seen = new Set();
    let seq = 0;

    for (const { id: controlId, group } of getControlGroups(controls)) {
      if (!group.tools || typeof group.tools !== "object") continue;
      const entries = Array.isArray(group.tools)
        ? group.tools.map((t, idx) => [String(t?.name || `tool-${idx}`), t])
        : Object.entries(group.tools);

      for (const [toolKey, tool] of entries) {
        if (!isRecognizedNyahrTool(toolKey, tool, declaredToolNames)) continue;
        const entryId = seen.has(toolKey) ? `${controlId}-${toolKey}` : toolKey;
        seen.add(entryId);
        passiveTools.push(
          normalizeCollectedEntry(entryId, tool, controlId, getToolOrder(toolKey, seq++), gameRef)
        );
      }
    }

    passiveTools.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

    return {
      ...emptyResult,
      active: false,
      mode: "native",
      tools: passiveTools,
      hubToolRegistered: true,
      targetGroupId: tokenGroupEntry.id
    };
  }

  // Consolidated mode: sweep recognized NYA tools into toolbox without mutating tool objects
  const collected = [];
  const sources = {};
  const removedEntries = [];
  const seenIds = new Set();
  const emptyCommandDeckGroups = [];
  let seq = 0;

  for (const { id: controlId, group } of getControlGroups(controls)) {
    if (!group.tools || typeof group.tools !== "object") continue;

    if (Array.isArray(group.tools)) {
      for (let i = group.tools.length - 1; i >= 0; i--) {
        const tool = group.tools[i];
        const toolKey = String(tool?.name || "");
        if (!isRecognizedNyahrTool(toolKey, tool, declaredToolNames)) continue;

        const destId = seenIds.has(toolKey) ? `${controlId}-${toolKey}` : toolKey;
        seenIds.add(destId);
        collected.push(
          normalizeCollectedEntry(destId, tool, controlId, getToolOrder(toolKey, seq++), gameRef)
        );
        sources[destId] = controlId;
        removedEntries.push({
          controlId,
          toolKey,
          index: i,
          isArrayTools: true,
          tool
        });
        group.tools.splice(i, 1);
      }
      if (controlId === "nyahr-command" && group.tools.length === 0) {
        emptyCommandDeckGroups.push(controlId);
      }
    } else {
      for (const [toolKey, tool] of Object.entries(group.tools)) {
        if (!isRecognizedNyahrTool(toolKey, tool, declaredToolNames)) continue;

        const destId = seenIds.has(toolKey) ? `${controlId}-${toolKey}` : toolKey;
        seenIds.add(destId);
        collected.push(
          normalizeCollectedEntry(destId, tool, controlId, getToolOrder(toolKey, seq++), gameRef)
        );
        sources[destId] = controlId;
        removedEntries.push({
          controlId,
          toolKey,
          index: -1,
          isArrayTools: false,
          tool
        });
        delete group.tools[toolKey];
      }
      if (controlId === "nyahr-command" && Object.keys(group.tools).length === 0) {
        emptyCommandDeckGroups.push(controlId);
      }
    }
  }

  // Ensure Hub open action is always present in the toolbox menu
  if (!seenIds.has(HUB_TOOL_NAME)) {
    collected.push(
      normalizeCollectedEntry(HUB_TOOL_NAME, hubTool, tokenGroupEntry.id, getToolOrder(HUB_TOOL_NAME, 0), gameRef)
    );
    sources[HUB_TOOL_NAME] = tokenGroupEntry.id;
  }

  // Remove orphaned empty nyahr-command deck if it was swept clean
  for (const emptyId of emptyCommandDeckGroups) {
    if (isArrayControls) {
      const idx = controls.findIndex((c) => c?.name === emptyId);
      if (idx >= 0) controls.splice(idx, 1);
    } else {
      delete controls[emptyId];
    }
  }

  collected.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

  const toolboxTool = buildActionTool(
    {
      name: TOOLBOX_CONTROL_NAME,
      title: localizeLabel(gameRef, "NYAHR_HUB.Controls.ToolboxTitle", "NYA Tactical Toolbox"),
      icon: "fa-solid fa-cubes-stacked",
      visible: true,
      order: 5,
      nyahrCommand: false,
      nyahrHubConsolidate: false
    },
    (event) => {
      onToggleToolbox?.(resolveAnchorElement(event));
    },
    gameRef
  );

  upsertToolInGroup(tokenGroupEntry.group, toolboxTool, isArrayControls);

  return {
    active: true,
    mode: "consolidated",
    format: isArrayControls ? "v13-array" : "v14-object",
    sweptCount: removedEntries.length,
    tools: collected,
    sources,
    removedEntries,
    hubToolRegistered: true,
    targetGroupId: tokenGroupEntry.id
  };
}

/**
 * Deterministically restore a previously consolidated `controls` object/array in-place.
 * In live Foundry, toggling consolidation off re-renders SceneControls fresh via hooks;
 * this helper additionally guarantees in-place reversibility on existing structures.
 *
 * @param {Record<string, any> | Array<Record<string, any>>} controls
 * @param {ReturnType<typeof processSceneControls>} sweepResult
 * @param {{ onOpenHub?: Function, gameRef?: any }} [options]
 */
export function restoreConsolidatedControls(controls, sweepResult, options = {}) {
  if (!controls || typeof controls !== "object" || !sweepResult) {
    return { restoredCount: 0 };
  }

  const isArrayControls = Array.isArray(controls);
  const groupsById = new Map(getControlGroups(controls).map((g) => [g.id, g.group]));

  const targetGroup =
    (sweepResult.targetGroupId && groupsById.get(sweepResult.targetGroupId)) ||
    findPrimaryTokenGroup(controls)?.group;

  if (targetGroup) {
    removeToolFromGroup(targetGroup, TOOLBOX_CONTROL_NAME);
  }

  let restoredCount = 0;
  // Restore array removals in ascending index order
  const ordered = [...(sweepResult.removedEntries || [])].sort((a, b) => a.index - b.index);
  for (const entry of ordered) {
    const group = groupsById.get(entry.controlId);
    if (!group) continue;
    const tools = ensureToolsContainer(group, entry.isArrayTools);
    if (Array.isArray(tools)) {
      const insertAt = entry.index >= 0 && entry.index <= tools.length ? entry.index : tools.length;
      tools.splice(insertAt, 0, entry.tool);
    } else {
      tools[entry.toolKey] = entry.tool;
    }
    restoredCount++;
  }

  // Re-ensure Hub's native open button is present
  if (targetGroup && !hasToolInGroup(targetGroup, HUB_TOOL_NAME)) {
    const gameRef = options.gameRef || globalThis.game;
    const hubTool = buildActionTool(
      {
        name: HUB_TOOL_NAME,
        title: localizeLabel(gameRef, "NYAHR_HUB.Controls.OpenHubTool", "NYA Hub (Alt+Shift+N)"),
        icon: "fa-solid fa-cubes-stacked",
        visible: true,
        order: 5
      },
      () => options.onOpenHub?.("deck"),
      gameRef
    );
    upsertToolInGroup(targetGroup, hubTool, isArrayControls);
  }

  return { restoredCount };
}

function hasToolInGroup(group, toolName) {
  if (!group?.tools) return false;
  if (Array.isArray(group.tools)) {
    return group.tools.some((t) => t?.name === toolName);
  }
  return Object.prototype.hasOwnProperty.call(group.tools, toolName);
}

/**
 * Stateful Foundry runtime manager wrapping the pure consolidator functions.
 */
export class ControlConsolidator {
  constructor({
    gameRef = null,
    hooksRef = null,
    uiRef = null,
    isConsolidateEnabled = () => false,
    getDeclaredToolNames = () => new Set(),
    onOpenHub = null,
    onToggleToolbox = null
  } = {}) {
    this._gameRef = gameRef;
    this._hooksRef = hooksRef;
    this._uiRef = uiRef;
    this._isConsolidateEnabled = isConsolidateEnabled;
    this._getDeclaredToolNames = getDeclaredToolNames;
    this._onOpenHub = onOpenHub;
    this._onToggleToolbox = onToggleToolbox;

    this._installed = false;
    this._hookFn = null;
    this._renderHookFn = null;
    this._autoResweepCount = 0;
    this._lastResult = {
      active: false,
      mode: "native",
      format: "v14-object",
      sweptCount: 0,
      tools: [],
      sources: {},
      removedEntries: [],
      hubToolRegistered: false,
      targetGroupId: null
    };
  }

  _game() {
    return this._gameRef || globalThis.game;
  }

  _hooks() {
    return this._hooksRef || globalThis.Hooks;
  }

  _ui() {
    return this._uiRef || globalThis.ui;
  }

  _moveHookToTail() {
    try {
      const list = this._hooks()?.events?.getSceneControlButtons;
      if (!Array.isArray(list) || !this._hookFn) return false;
      const idx = list.findIndex((entry) => entry?.fn === this._hookFn);
      if (idx < 0 || idx === list.length - 1) return false;
      const [entry] = list.splice(idx, 1);
      list.push(entry);
      return true;
    } catch {
      return false;
    }
  }

  _yieldHookFromTail() {
    try {
      const list = this._hooks()?.events?.getSceneControlButtons;
      if (!Array.isArray(list) || !this._hookFn) return false;
      const idx = list.findIndex((entry) => entry?.fn === this._hookFn);
      if (idx <= 0) return false;
      const [entry] = list.splice(idx, 1);
      list.unshift(entry);
      return true;
    } catch {
      return false;
    }
  }

  hasHubToolRegistered(controlsApp = this._ui()?.controls) {
    const allControls = controlsApp?.controls;
    if (!allControls || typeof allControls !== "object") return false;
    for (const { group } of getControlGroups(allControls)) {
      if (hasToolInGroup(group, HUB_TOOL_NAME) || hasToolInGroup(group, TOOLBOX_CONTROL_NAME)) {
        return true;
      }
    }
    return false;
  }

  _hasUnsweptTools(controlsApp) {
    const allControls = controlsApp?.controls;
    if (!allControls || typeof allControls !== "object") return false;
    const declared = this._getDeclaredToolNames();
    for (const { group } of getControlGroups(allControls)) {
      if (!group.tools || typeof group.tools !== "object") continue;
      const entries = Array.isArray(group.tools)
        ? group.tools.map((t) => [String(t?.name || ""), t])
        : Object.entries(group.tools);
      for (const [toolKey, tool] of entries) {
        if (isRecognizedNyahrTool(toolKey, tool, declared)) return true;
      }
    }
    return false;
  }

  install() {
    if (this._installed) return;
    const H = this._hooks();
    if (!H?.on) return;
    this._installed = true;

    this._hookFn = (controls) => {
      this._lastResult = processSceneControls(controls, {
        consolidateEnabled: Boolean(this._isConsolidateEnabled()),
        declaredToolNames: this._getDeclaredToolNames(),
        onOpenHub: this._onOpenHub,
        onToggleToolbox: this._onToggleToolbox,
        gameRef: this._game()
      });
    };

    H.on("getSceneControlButtons", this._hookFn);
    if (this._isConsolidateEnabled()) {
      this._moveHookToTail();
    }

    this._renderHookFn = (app) => {
      if (!this._isConsolidateEnabled()) {
        this._autoResweepCount = 0;
        return;
      }
      if (!this._hasUnsweptTools(app)) {
        this._autoResweepCount = 0;
        return;
      }
      if (this._autoResweepCount >= MAX_AUTO_RESWEEPS) return;
      this._autoResweepCount++;
      this._moveHookToTail();
      if (typeof globalThis.queueMicrotask === "function") {
        globalThis.queueMicrotask(() => this.refresh({ isAutoResweep: true }));
      } else {
        this.refresh({ isAutoResweep: true });
      }
    };

    H.on("renderSceneControls", this._renderHookFn);
  }

  uninstall() {
    if (!this._installed) return;
    const H = this._hooks();
    if (H?.off) {
      if (this._hookFn) H.off("getSceneControlButtons", this._hookFn);
      if (this._renderHookFn) H.off("renderSceneControls", this._renderHookFn);
    }
    this._installed = false;
    this._hookFn = null;
    this._renderHookFn = null;
    this._autoResweepCount = 0;
  }

  refresh({ isAutoResweep = false } = {}) {
    if (!isAutoResweep) {
      this._autoResweepCount = 0;
    }
    if (this._isConsolidateEnabled()) {
      this._moveHookToTail();
    } else {
      this._yieldHookFromTail();
    }
    const controlsApp = this._ui()?.controls;
    if (!controlsApp || typeof controlsApp.render !== "function") return false;

    const currentControl = controlsApp.control?.name || controlsApp.activeControl;
    const renderOpts = { reset: true };
    if (currentControl === "nyahr-command" || currentControl === TOOLBOX_CONTROL_NAME) {
      renderOpts.control = "tokens";
    }

    try {
      controlsApp.render(renderOpts);
      return true;
    } catch (err) {
      console.warn(`[${MODULE_ID}] Failed to refresh SceneControls`, err);
      return false;
    }
  }

  getToolboxTools() {
    return this._lastResult.tools.map((entry) => ({
      id: entry.id,
      name: entry.name,
      title: entry.title,
      icon: entry.icon,
      sourceControl: entry.sourceControl,
      group: entry.group,
      order: entry.order,
      toggle: entry.toggle,
      active: Boolean(entry.toolRef?.active ?? entry.active),
      button: entry.button
    }));
  }

  invokeToolboxTool(toolId, event = null) {
    const entry = this._lastResult.tools.find((t) => t.id === toolId || t.name === toolId);
    if (!entry?.toolRef) {
      return { ok: false, toolId, error: `Unknown toolbox tool: ${toolId}` };
    }
    const tool = entry.toolRef;
    try {
      if (tool.toggle) {
        const nextActive = !Boolean(tool.active);
        tool.active = nextActive;
        entry.active = nextActive;
        if (typeof tool.onChange === "function") {
          tool.onChange(event, nextActive);
        } else if (typeof tool.onClick === "function") {
          tool.onClick(nextActive);
        }
        return { ok: true, toolId: entry.id, active: nextActive };
      }
      if (typeof tool.onChange === "function") {
        tool.onChange(event, true);
      } else if (typeof tool.onClick === "function") {
        tool.onClick(event);
      }
      return { ok: true, toolId: entry.id, active: false };
    } catch (err) {
      return {
        ok: false,
        toolId: entry.id,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  getStats() {
    return {
      installed: this._installed,
      active: Boolean(this._lastResult.active),
      mode: this._lastResult.mode,
      format: this._lastResult.format,
      sweptCount: this._lastResult.sweptCount,
      trackedTools: this._lastResult.tools.length,
      sources: { ...this._lastResult.sources }
    };
  }
}

export function createControlConsolidator(options) {
  return new ControlConsolidator(options);
}
