/**
 * Three-tier zero-hardcoding NYA Ecosystem Discovery Engine.
 *
 * Priority order:
 *   Tier 1: Explicit runtime registration via registerModule(descriptor)
 *   Tier 2: Declarative manifest metadata via module.json -> flags.nyahrHub
 *   Tier 3: Automatic heuristic detection (nyahr-* prefix, title pattern,
 *           NYAHR Foundry Team author, known legacy family IDs, or
 *           user-configured customManagedIds) with automatic category inference,
 *           API action sniffing, quality setting inference, and dependency checks.
 *
 * Pure ESM: zero Foundry or DOM dependencies.
 */

import {
  CATEGORY_MAP,
  DEFAULT_CATEGORY_ID,
  KNOWN_FAMILY_IDS,
  MANIFEST_FLAG_KEY,
  MODULE_ID,
  STANDARD_ACTION_METHODS
} from "../constants.js";
import { hubFormat, hubLocalize } from "../i18n.js";

const ECOSYSTEM_TITLE_REGEX = /【NYA|NYAHR|亵渎堡垒/i;
const AUTHOR_SIGNATURES = Object.freeze(["nyahr foundry team", "bastion engineering team"]);

const TITLE_PREFIX_CATEGORY_RULES = Object.freeze([
  { pattern: /^【NYA(中枢|界面|镜头|视效|状态|特效)】/i, category: "ui-hud" },
  { pattern: /^【NYA(地形|墙体|全息|移动|光照|场景)】/i, category: "terrain-map" },
  { pattern: /^【NYA(经济|军械|物资|枪匠|装备|掠夺|搜刮|补给)】/i, category: "gear-economy" },
  { pattern: /^【NYA(载具|机甲|骑乘|生存|医疗|创伤)】/i, category: "vehicles-survival" },
  { pattern: /^【NYA(支援|战斗|智能|先攻|法术|防护|骇客|巡逻|指挥)】/i, category: "combat-ai" },
  { pattern: /^【NYA(工坊|工具|研究|性能|规则)】/i, category: "tools-perf" }
]);

/**
 * Generic domain keywords used for heuristic category inference.
 * Uses word-boundary expressions for English tokens so substrings like "terrain"
 * never falsely trigger "ai". Contains zero hardcoded future module IDs.
 */
const CATEGORY_KEYWORD_PATTERNS = Object.freeze({
  "combat-ai": [
    /(?:^|[^a-z])(ai|rts|combat|initiative|cluster|stratagem|stratagems|shield|shields|arcane|spell|focus|netrunner|hack|patrol|auto-resolve|crew|turret|artillery)(?:$|[^a-z])/i,
    /战斗|先攻|智能|支援|空袭|炮塔|护盾|力场|法术|星环|咏唱|聚能|骇客|巡逻|指挥官|自动战斗|重武器|战术大脑/
  ],
  "terrain-map": [
    /(?:^|[^a-z])(terrain|wall|walls|holo|map|minimap|sandtable|token|tokens|nav|navigation|elevation|level|levels|light|lights|laser|cover|scene)(?:$|[^a-z])/i,
    /地形|掩体|墙体|全息|沙盘|小地图|分层|导航|光源|激光|场景|楼层/
  ],
  "gear-economy": [
    /(?:^|[^a-z])(market|economy|armory|quartermaster|gunsmith|plate|plates|armor|inventory|loot|container|containers|gear|weapon|weapons|flea|shop|vendor|loadout)(?:$|[^a-z])/i,
    /军械|经济|市场|跳蚤|装备|行囊|背包|保险箱|改枪|枪匠|插板|背心|战利品|搜刮|掉落|物资|出勤/
  ],
  "ui-hud": [
    /(?:^|[^a-z])(hub|ui|hud|radial|camera|cinematic|smooth-camera|condition|effects|halo|death|theatre|theater|login|fx|vfx|theme|overlay|director|view)(?:$|[^a-z])/i,
    /界面|中枢|星盘|镜头|运镜|特效|状态|主题|终端|视觉|剧场|光环/
  ],
  "vehicles-survival": [
    /(?:^|[^a-z])(vehicle|vehicles|mech|mechs|rideable|mount|survival|ration|rations|food|mortal|needs|trauma|medical|hunger|thirst|driving)(?:$|[^a-z])/i,
    /载具|机甲|骑乘|生存|食物|补给|医疗|创伤|饥饿|口渴|装甲/
  ],
  "tools-perf": [
    /(?:^|[^a-z])(rule|helper|profiler|perf|performance|benchmark|research|notes|tool|tools|util|debug|mcp|diagnostic)(?:$|[^a-z])/i,
    /工坊|工具|研究|笔记|性能|规则|助手|诊断|分析/
  ]
});

const DYNAMIC_ACTION_METHOD_REGEX = /^(open|toggle|show)[A-Z][A-Za-z0-9]*$/;
const GM_METHOD_HINT_REGEX = /(gm|admin|config|manager|director|editor|palette|profiler)/i;

const QUALITY_SETTING_KEY_REGEX =
  /(quality|preset|vfx|fx|motion|effect|particle|shader|bloom|glow|shadow|render|graphics|perf|fps|animation|anim|blur|ripple|shake|backdrop|trail|ambient|cinematic|weather|detail|画质|特效|粒子|光影|动效|渲染|性能|动画|模糊|震动|背景)/i;
const QUALITY_INVERTED_KEY_REGEX =
  /^(disable|no|reduce|reduced|lowperf|lowpower|static|eco|skip|suppress|minimal)/i;
const NON_QUALITY_KEY_REGEX =
  /(consolidate|catalog|custommanaged|pinned|lasttab|autocheck|activequalitypreset|recommendedqualitypreset|hotkey|keybind|secret|token|apikey|password|webhook|url|endpoint|gmOnly|debugLog)/i;

const LOW_CHOICE_TOKENS = ["off", "none", "static", "disabled", "low", "minimal", "eco", "0", "false"];
const BALANCED_CHOICE_TOKENS = ["lite", "medium", "balanced", "normal", "standard", "default", "mid", "1"];
const HIGH_CHOICE_TOKENS = ["full", "high", "ultra", "max", "cinematic", "enhanced", "extreme", "2", "true"];

/**
 * Convert Map, Set, Array, Collection, or plain object into an array.
 * @param {any} collection
 * @returns {any[]}
 */
function toArray(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (collection instanceof Set) return Array.from(collection);
  if (collection instanceof Map) return Array.from(collection.values());
  if (typeof collection.values === "function") {
    try {
      return Array.from(collection.values());
    } catch {
      return [];
    }
  }
  if (typeof collection === "object") return Object.values(collection);
  return [];
}

/**
 * Normalize a Set/Array/iterable of string IDs into a Set<string>.
 * @param {any} input
 * @returns {Set<string>}
 */
function toIdSet(input) {
  const result = new Set();
  if (!input) return result;
  if (typeof input === "string") {
    for (const part of input.split(",")) {
      const trimmed = part.trim();
      if (trimmed) result.add(trimmed);
    }
    return result;
  }
  for (const item of toArray(input)) {
    if (typeof item === "string" && item.trim()) {
      result.add(item.trim());
    } else if (item && typeof item === "object" && typeof item.id === "string" && item.id.trim()) {
      result.add(item.id.trim());
    }
  }
  return result;
}

/**
 * Normalize explicit registrations (Map, Object, or Array) into a Map<string, object>.
 * @param {any} registrations
 * @returns {Map<string, Record<string, any>>}
 */
function toRegistrationMap(registrations) {
  const map = new Map();
  if (!registrations) return map;
  if (registrations instanceof Map) {
    for (const [id, descriptor] of registrations.entries()) {
      if (typeof id === "string" && id && descriptor && typeof descriptor === "object") {
        map.set(id, descriptor);
      }
    }
    return map;
  }
  if (Array.isArray(registrations)) {
    for (const descriptor of registrations) {
      const id = descriptor?.id || descriptor?.moduleId;
      if (typeof id === "string" && id) {
        map.set(id, descriptor);
      }
    }
    return map;
  }
  if (typeof registrations === "object") {
    for (const [key, descriptor] of Object.entries(registrations)) {
      if (descriptor && typeof descriptor === "object") {
        const id = descriptor.id || descriptor.moduleId || key;
        if (typeof id === "string" && id) map.set(id, descriptor);
      }
    }
  }
  return map;
}

/**
 * Safely read flags.nyahrHub metadata from a module manifest/instance.
 * @param {Record<string, any>} mod
 * @returns {Record<string, any> | null}
 */
function getManifestHubFlags(mod) {
  if (!mod || typeof mod !== "object") return null;
  const flags = mod.flags;
  if (!flags) return null;
  const raw = flags instanceof Map ? flags.get(MANIFEST_FLAG_KEY) : flags[MANIFEST_FLAG_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw;
}

/**
 * Extract normalized author names from a Foundry module object or manifest.
 * @param {Record<string, any>} mod
 * @returns {string[]}
 */
function extractAuthorNames(mod) {
  const authors = [];
  if (!mod || typeof mod !== "object") return authors;
  for (const entry of toArray(mod.authors)) {
    if (typeof entry === "string" && entry.trim()) {
      authors.push(entry.trim());
    } else if (entry && typeof entry === "object" && typeof entry.name === "string" && entry.name.trim()) {
      authors.push(entry.name.trim());
    }
  }
  if (typeof mod.author === "string" && mod.author.trim() && !authors.includes(mod.author.trim())) {
    authors.push(mod.author.trim());
  }
  return authors;
}

/**
 * Derive a compact display name from a full NYA module title.
 * Example: "【NYA全息】战术小地图与3D沙盘 (NYAHR Holo Map)" -> "战术小地图与3D沙盘"
 * @param {string} title
 * @param {string} fallbackId
 * @returns {string}
 */
function deriveShortName(title, fallbackId) {
  if (typeof title !== "string" || !title.trim()) return fallbackId || "";
  const cleaned = title
    .replace(/^【[^】]+】\s*/, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
  return cleaned || title.trim() || fallbackId || "";
}

/**
 * Convert camelCase API method name into a readable label.
 * @param {string} methodName
 * @returns {{ label: string, enLabel: string }}
 */
function formatMethodLabel(methodName) {
  const spaced = methodName
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (ch) => ch.toUpperCase());
  if (methodName.startsWith("toggle")) {
    const subject = spaced.replace(/^Toggle\s*/i, "");
    return {
      label: hubFormat("NYAHR_HUB.StandardActions.DynamicToggle", { subject }, `Toggle ${subject}`).trim(),
      enLabel: spaced
    };
  }
  if (methodName.startsWith("show")) {
    const subject = spaced.replace(/^Show\s*/i, "");
    return {
      label: hubFormat("NYAHR_HUB.StandardActions.DynamicShow", { subject }, `Show ${subject}`).trim(),
      enLabel: spaced
    };
  }
  const subject = spaced.replace(/^Open\s*/i, "");
  return {
    label: hubFormat("NYAHR_HUB.StandardActions.DynamicOpen", { subject }, `Open ${subject}`).trim(),
    enLabel: spaced
  };
}

/**
 * Internal match classification supporting Tier 1 > Tier 2 > Tier 3 discovery.
 * @param {Record<string, any>} mod
 * @param {object} [options]
 * @returns {{ matched: boolean, tier: 1|2|3|0, source: string, isCustomManaged: boolean, reason: string }}
 */
function classifyCandidate(mod, options = {}) {
  if (!mod || typeof mod !== "object" || typeof mod.id !== "string" || !mod.id.trim()) {
    return { matched: false, tier: 0, source: "none", isCustomManaged: false, reason: "invalid-module" };
  }

  const id = mod.id.trim();
  const explicitMap = toRegistrationMap(options.explicitRegistrations);
  const customSet = toIdSet(options.customManagedIds);
  const knownFamilySet = options.knownFamilyIds ? toIdSet(options.knownFamilyIds) : KNOWN_FAMILY_IDS;
  const isCustomManaged = customSet.has(id);

  // Tier 1: explicit runtime registration via registerModule
  if (explicitMap.has(id)) {
    return {
      matched: true,
      tier: 1,
      source: "explicit",
      isCustomManaged,
      reason: "explicit-registration"
    };
  }

  // Tier 2: declarative module.json flags.nyahrHub
  const hubFlags = getManifestHubFlags(mod);
  if (hubFlags && hubFlags.ignore !== true && hubFlags.enabled !== false) {
    return {
      matched: true,
      tier: 2,
      source: "manifest",
      isCustomManaged,
      reason: "manifest-flag"
    };
  }

  // Tier 3: heuristic detection
  if (id.toLowerCase().startsWith("nyahr-")) {
    return {
      matched: true,
      tier: 3,
      source: "heuristic",
      isCustomManaged,
      reason: "id-prefix"
    };
  }

  if (typeof mod.title === "string" && ECOSYSTEM_TITLE_REGEX.test(mod.title)) {
    return {
      matched: true,
      tier: 3,
      source: "heuristic",
      isCustomManaged,
      reason: "title-pattern"
    };
  }

  const authors = extractAuthorNames(mod);
  if (authors.some((name) => { const low = name.toLowerCase(); return AUTHOR_SIGNATURES.some((sig) => low.includes(sig)); })) {
    return {
      matched: true,
      tier: 3,
      source: "heuristic",
      isCustomManaged,
      reason: "author-signature"
    };
  }

  if (knownFamilySet.has(id)) {
    return {
      matched: true,
      tier: 3,
      source: "heuristic",
      isCustomManaged,
      reason: "known-family-id"
    };
  }

  if (isCustomManaged) {
    return {
      matched: true,
      tier: 3,
      source: "custom",
      isCustomManaged: true,
      reason: "custom-managed"
    };
  }

  return { matched: false, tier: 0, source: "none", isCustomManaged: false, reason: "not-ecosystem" };
}

/**
 * Determine whether a module qualifies as a NYA ecosystem candidate under
 * Tier 1 (explicit), Tier 2 (manifest flags.nyahrHub), or Tier 3 (heuristics/custom).
 * @param {Record<string, any>} mod
 * @param {object} [options]
 * @returns {boolean}
 */
export function isEcosystemCandidate(mod, options = {}) {
  return classifyCandidate(mod, options).matched;
}

/**
 * Infer one of the 6 standard NYA categories for a module.
 * Explicit declared category and manifest category always win over heuristics.
 * @param {Record<string, any>} mod
 * @param {string} [declaredCategory]
 * @returns {string}
 */
export function inferCategory(mod, declaredCategory) {
  if (typeof declaredCategory === "string" && CATEGORY_MAP[declaredCategory]) {
    return declaredCategory;
  }

  const manifestCategory = getManifestHubFlags(mod)?.category;
  if (typeof manifestCategory === "string" && CATEGORY_MAP[manifestCategory]) {
    return manifestCategory;
  }

  const id = typeof mod?.id === "string" ? mod.id : "";
  const title = typeof mod?.title === "string" ? mod.title : "";
  const description = typeof mod?.description === "string" ? mod.description : "";

  for (const rule of TITLE_PREFIX_CATEGORY_RULES) {
    if (rule.pattern.test(title)) {
      return rule.category;
    }
  }

  let bestCategory = DEFAULT_CATEGORY_ID;
  let bestScore = 0;

  for (const [categoryId, patterns] of Object.entries(CATEGORY_KEYWORD_PATTERNS)) {
    let score = 0;
    for (const pattern of patterns) {
      if (pattern.test(id)) score += 3;
      if (pattern.test(title)) score += 2;
      if (pattern.test(description)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = categoryId;
    }
  }

  return bestCategory;
}

/**
 * Safely inspect a module's public `api` object without invoking any methods
 * and derive quick-launch action descriptors.
 * @param {Record<string, any> | null | undefined} api
 * @param {{ maxActions?: number }} [options]
 * @returns {Array<{ id: string, label: string, enLabel: string, apiMethod: string, args: any[], icon: string, gmOnly: boolean, source: string }>}
 */
export function sniffApiActions(api, options = {}) {
  if (!api || (typeof api !== "object" && typeof api !== "function")) return [];
  const maxActions = Number.isInteger(options.maxActions) && options.maxActions > 0 ? options.maxActions : 6;

  // Collect callable public method names from own properties and prototype chain (1 level)
  const callableNames = new Set();
  for (const key of Object.keys(api)) {
    if (!key.startsWith("_") && typeof api[key] === "function") {
      callableNames.add(key);
    }
  }
  const proto = Object.getPrototypeOf(api);
  if (proto && proto !== Object.prototype && proto !== Function.prototype) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key === "constructor" || key.startsWith("_")) continue;
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (desc && typeof desc.value === "function") {
        callableNames.add(key);
      }
    }
  }

  const actions = [];
  const seenMethods = new Set();

  // First pass: standard well-known NYA API entry points in canonical order
  for (const spec of STANDARD_ACTION_METHODS) {
    if (actions.length >= maxActions) break;
    if (callableNames.has(spec.method) && !seenMethods.has(spec.method)) {
      seenMethods.add(spec.method);
      actions.push({
        id: `sniff-${spec.method}`,
        label: hubLocalize(spec.labelKey, spec.enLabel || spec.label),
        enLabel: spec.enLabel,
        labelKey: spec.labelKey || null,
        apiMethod: spec.method,
        args: [],
        icon: spec.icon,
        gmOnly: Boolean(spec.gmOnly),
        source: "sniffed"
      });
    }
  }

  // Second pass: dynamic open*/toggle*/show* methods for future unknown modules
  const remaining = Array.from(callableNames)
    .filter((name) => !seenMethods.has(name) && DYNAMIC_ACTION_METHOD_REGEX.test(name))
    .sort((a, b) => a.localeCompare(b));

  for (const methodName of remaining) {
    if (actions.length >= maxActions) break;
    seenMethods.add(methodName);
    const formatted = formatMethodLabel(methodName);
    actions.push({
      id: `sniff-${methodName}`,
      label: formatted.label,
      enLabel: formatted.enLabel,
      apiMethod: methodName,
      args: [],
      icon: methodName.startsWith("toggle")
        ? "fa-solid fa-toggle-on"
        : "fa-solid fa-arrow-up-right-from-square",
      gmOnly: GM_METHOD_HINT_REGEX.test(methodName),
      source: "sniffed"
    });
  }

  return actions;
}

/**
 * Normalize declared action descriptors from Tier 1 or Tier 2 metadata.
 * @param {any[]} rawActions
 * @param {string} source
 * @returns {Array<object>}
 */
function normalizeDeclaredActions(rawActions, source) {
  if (!Array.isArray(rawActions)) return [];
  const normalized = [];
  const seen = new Set();

  for (let i = 0; i < rawActions.length; i += 1) {
    const item = rawActions[i];
    if (!item || typeof item !== "object") continue;
    const apiMethod = typeof item.apiMethod === "string" ? item.apiMethod.trim() : "";
    const handler =
      typeof item.handler === "function"
        ? item.handler
        : typeof item.onClick === "function"
          ? item.onClick
          : typeof item.callback === "function"
            ? item.callback
            : null;
    if (!apiMethod && !handler) continue;
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `${source}-${apiMethod || i}`;
    if (seen.has(id)) continue;
    seen.add(id);
    normalized.push({
      id,
      label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : apiMethod || id,
      enLabel: typeof item.enLabel === "string" && item.enLabel.trim() ? item.enLabel.trim() : item.label || apiMethod || id,
      labelKey: typeof item.labelKey === "string" && item.labelKey.trim() ? item.labelKey.trim() : null,
      apiMethod: apiMethod || null,
      args: Array.isArray(item.args) ? [...item.args] : [],
      handler,
      icon: typeof item.icon === "string" && item.icon.trim()
        ? item.icon.trim()
        : "fa-solid fa-arrow-up-right-from-square",
      gmOnly: Boolean(item.gmOnly),
      source
    });
  }

  return normalized;
}

/**
 * Pick best choice key from a Foundry setting's `choices` object for a target tier.
 * @param {Record<string, any>} choices
 * @param {string[]} preferredTokens
 * @returns {string | null}
 */
function matchChoiceByTokens(choices, preferredTokens) {
  const entries = Object.entries(choices);
  for (const token of preferredTokens) {
    for (const [key, label] of entries) {
      const k = String(key).toLowerCase().trim();
      const l = String(label ?? "").toLowerCase().trim();
      if (k === token || l === token) return key;
    }
  }
  for (const token of preferredTokens) {
    for (const [key, label] of entries) {
      const k = String(key).toLowerCase();
      const l = String(label ?? "").toLowerCase();
      if (k.includes(token) || l.includes(token)) return key;
    }
  }
  return null;
}

/**
 * Infer low/balanced/high quality setting mappings when a module does not explicitly
 * declare `qualitySettings` in Tier 1 or Tier 2 metadata.
 * @param {Array<Record<string, any>>} [settingsList]
 * @param {Array<Record<string, any>>} [declaredRules]
 * @param {{ includeInferred?: boolean }} [options]
 * @returns {Array<{ key: string, low: any, balanced: any, high: any, scope: string, source: string }>}
 */
export function inferQualitySettings(settingsList = [], declaredRules = [], options = {}) {
  const result = [];
  const seenKeys = new Set();
  const settingsByKey = new Map();

  for (const setting of toArray(settingsList)) {
    if (setting && typeof setting.key === "string" && setting.key.trim()) {
      settingsByKey.set(setting.key.trim(), setting);
    }
  }

  // Always preserve valid declared rules first
  for (const rule of toArray(declaredRules)) {
    if (!rule || typeof rule !== "object" || typeof rule.key !== "string" || !rule.key.trim()) continue;
    const key = rule.key.trim();
    if (seenKeys.has(key)) continue;
    if (rule.low === undefined && rule.balanced === undefined && rule.high === undefined) continue;
    seenKeys.add(key);
    const meta = settingsByKey.get(key);
    result.push({
      key,
      low: rule.low,
      balanced: rule.balanced,
      high: rule.high,
      scope: rule.scope || meta?.scope || "client",
      source: rule.source || "declared"
    });
  }

  // Fallback heuristic inference when declared rules are absent (or includeInferred requested)
  if (result.length > 0 && !options.includeInferred) {
    return result;
  }

  for (const setting of toArray(settingsList)) {
    if (!setting || typeof setting !== "object" || typeof setting.key !== "string") continue;
    const key = setting.key.trim();
    if (!key || seenKeys.has(key)) continue;
    if (NON_QUALITY_KEY_REGEX.test(key)) continue;

    const searchText = `${key} ${setting.name || ""} ${setting.hint || ""}`;
    if (!QUALITY_SETTING_KEY_REGEX.test(searchText)) continue;

    const scope = setting.scope || "client";

    // Case 1: Choices dropdown
    if (setting.choices && typeof setting.choices === "object" && !Array.isArray(setting.choices)) {
      const choiceKeys = Object.keys(setting.choices);
      if (choiceKeys.length >= 2) {
        const low = matchChoiceByTokens(setting.choices, LOW_CHOICE_TOKENS) ?? choiceKeys[0];
        const high = matchChoiceByTokens(setting.choices, HIGH_CHOICE_TOKENS) ?? choiceKeys[choiceKeys.length - 1];
        const midIndex = Math.floor(choiceKeys.length / 2);
        const balanced =
          matchChoiceByTokens(setting.choices, BALANCED_CHOICE_TOKENS) ??
          (choiceKeys.length >= 3 ? choiceKeys[midIndex] : high);

        seenKeys.add(key);
        result.push({ key, low, balanced, high, scope, source: "inferred" });
        continue;
      }
    }

    // Case 2: Boolean visual/FX/performance switch
    const isBooleanType =
      setting.type === Boolean ||
      setting.type === "boolean" ||
      typeof setting.default === "boolean";

    if (isBooleanType) {
      const inverted = QUALITY_INVERTED_KEY_REGEX.test(key);
      seenKeys.add(key);
      result.push({
        key,
        low: inverted ? true : false,
        balanced: inverted ? false : true,
        high: inverted ? false : true,
        scope,
        source: "inferred"
      });
      continue;
    }

    // Case 3: Bounded numeric range (e.g., particle count / VFX density / animation scale)
    const isNumberType =
      setting.type === Number ||
      setting.type === "number" ||
      typeof setting.default === "number";

    if (
      isNumberType &&
      setting.range &&
      typeof setting.range.min === "number" &&
      typeof setting.range.max === "number" &&
      setting.range.max > setting.range.min
    ) {
      const { min, max, step = 1 } = setting.range;
      const safeStep = typeof step === "number" && step > 0 ? step : 1;
      const rawMid = typeof setting.default === "number" && setting.default >= min && setting.default <= max
        ? setting.default
        : min + (max - min) * 0.5;
      const snappedMid = Math.min(max, Math.max(min, min + Math.round((rawMid - min) / safeStep) * safeStep));
      const inverted = QUALITY_INVERTED_KEY_REGEX.test(key);
      seenKeys.add(key);
      result.push({
        key,
        low: inverted ? max : min,
        balanced: snappedMid,
        high: inverted ? min : max,
        scope,
        source: "inferred"
      });
    }
  }

  return result;
}

/**
 * Inspect module relationships to detect missing or inactive required module dependencies.
 * Checks against ALL installed modules (including non-NYA dependencies like lib-wrapper).
 * @param {Record<string, any>} mod
 * @param {Map<string, Record<string, any>>} allModulesMap
 * @returns {{ missingDependencies: Array<object>, optionalDependencies: Array<object> }}
 */
function inspectDependencies(mod, allModulesMap) {
  const missingDependencies = [];
  const optionalDependencies = [];
  const seenRequired = new Set();

  const requiresList = [
    ...toArray(mod?.relationships?.requires),
    ...toArray(mod?.dependencies)
  ];

  for (const dep of requiresList) {
    if (!dep || typeof dep !== "object") continue;
    const depType = typeof dep.type === "string" ? dep.type.toLowerCase() : "module";
    if (depType && depType !== "module") continue;
    const depId = typeof dep.id === "string" ? dep.id.trim() : typeof dep.name === "string" ? dep.name.trim() : "";
    if (!depId || seenRequired.has(depId)) continue;
    seenRequired.add(depId);

    const installedDep = allModulesMap.get(depId);
    if (!installedDep) {
      missingDependencies.push({
        id: depId,
        reason: "not-installed",
        installedVersion: null,
        compatibility: dep.compatibility || null
      });
    } else if (!installedDep.active) {
      missingDependencies.push({
        id: depId,
        reason: "inactive",
        installedVersion: installedDep.version || "",
        compatibility: dep.compatibility || null
      });
    }
  }

  const seenOptional = new Set();
  for (const opt of toArray(mod?.relationships?.optional)) {
    if (!opt || typeof opt !== "object") continue;
    const optType = typeof opt.type === "string" ? opt.type.toLowerCase() : "module";
    if (optType && optType !== "module") continue;
    const optId = typeof opt.id === "string" ? opt.id.trim() : typeof opt.name === "string" ? opt.name.trim() : "";
    if (!optId || seenOptional.has(optId)) continue;
    seenOptional.add(optId);
    const installedOpt = allModulesMap.get(optId);
    optionalDependencies.push({
      id: optId,
      installed: Boolean(installedOpt),
      active: Boolean(installedOpt?.active),
      installedVersion: installedOpt?.version || null
    });
  }

  return { missingDependencies, optionalDependencies };
}

/**
 * Retrieve module setting metadata array from Map or plain object.
 * @param {any} settingsByModule
 * @param {string} moduleId
 * @returns {Array<Record<string, any>>}
 */
function getSettingsForModule(settingsByModule, moduleId) {
  if (!settingsByModule || !moduleId) return [];
  if (settingsByModule instanceof Map) {
    return toArray(settingsByModule.get(moduleId));
  }
  if (typeof settingsByModule === "object") {
    return toArray(settingsByModule[moduleId]);
  }
  return [];
}

/**
 * Merge unique string arrays while preserving order.
 * @param {...any} arrays
 * @returns {string[]}
 */
function mergeUniqueStrings(...arrays) {
  const result = [];
  const seen = new Set();
  for (const arr of arrays) {
    for (const value of toArray(arr)) {
      if (typeof value === "string" && value.trim() && !seen.has(value.trim())) {
        seen.add(value.trim());
        result.push(value.trim());
      }
    }
  }
  return result;
}

/**
 * Discover and normalize all NYA ecosystem modules using the 3-tier priority protocol:
 *   Tier 1 (explicit registerModule) > Tier 2 (manifest flags.nyahrHub) > Tier 3 (heuristics / custom).
 *
 * @param {object} [input]
 * @param {Iterable<any> | Map<string, any> | Record<string, any>} [input.modules]
 * @param {Map<string, any> | Record<string, any> | Array<any>} [input.explicitRegistrations]
 * @param {Iterable<string> | string[]} [input.customManagedIds]
 * @param {Map<string, any[]> | Record<string, any[]>} [input.settingsByModule]
 * @param {Iterable<string>} [input.knownFamilyIds]
 * @param {boolean} [input.includeInactive=true]
 * @returns {Array<Record<string, any>>}
 */
export function discoverEcosystemModules(input = {}) {
  const {
    modules = [],
    explicitRegistrations = null,
    customManagedIds = [],
    settingsByModule = null,
    knownFamilyIds = KNOWN_FAMILY_IDS,
    includeInactive = true
  } = input;

  const moduleList = toArray(modules);
  const allModulesMap = new Map();
  for (const mod of moduleList) {
    if (mod && typeof mod === "object" && typeof mod.id === "string" && mod.id.trim()) {
      allModulesMap.set(mod.id.trim(), mod);
    }
  }

  const explicitMap = toRegistrationMap(explicitRegistrations);
  const customSet = toIdSet(customManagedIds);
  const candidateOptions = {
    explicitRegistrations: explicitMap,
    customManagedIds: customSet,
    knownFamilyIds
  };

  const discovered = [];
  const handledIds = new Set();

  for (const mod of allModulesMap.values()) {
    const classification = classifyCandidate(mod, candidateOptions);
    if (!classification.matched) continue;
    if (!includeInactive && !mod.active) continue;

    handledIds.add(mod.id);
    const tier1 = explicitMap.get(mod.id) || null;
    const tier2 = getManifestHubFlags(mod);
    const moduleSettings = getSettingsForModule(settingsByModule, mod.id);

    const category = inferCategory(mod, tier1?.category || tier2?.category);
    const categoryMeta = CATEGORY_MAP[category] || CATEGORY_MAP[DEFAULT_CATEGORY_ID];

    const title = (typeof tier1?.title === "string" && tier1.title.trim()) || mod.title || mod.id;
    const shortName =
      (typeof tier1?.shortName === "string" && tier1.shortName.trim()) ||
      (typeof tier2?.shortName === "string" && tier2.shortName.trim()) ||
      deriveShortName(title, mod.id);
    const shortNameKey =
      (typeof tier1?.shortNameKey === "string" && tier1.shortNameKey.trim()) ||
      (typeof tier2?.shortNameKey === "string" && tier2.shortNameKey.trim()) ||
      null;
    const enShortName =
      (typeof tier1?.enShortName === "string" && tier1.enShortName.trim()) ||
      (typeof tier2?.enShortName === "string" && tier2.enShortName.trim()) ||
      null;

    const icon =
      (typeof tier1?.icon === "string" && tier1.icon.trim()) ||
      (typeof tier2?.icon === "string" && tier2.icon.trim()) ||
      categoryMeta.icon;

    const accent =
      (typeof tier1?.accent === "string" && tier1.accent.trim()) ||
      (typeof tier2?.accent === "string" && tier2.accent.trim()) ||
      categoryMeta.accent;

    const edition =
      (typeof tier1?.edition === "string" && tier1.edition.trim()) ||
      (typeof tier2?.edition === "string" && tier2.edition.trim()) ||
      "public";

    // Actions priority: Tier 1 explicit > Tier 2 manifest > Tier 3 sniffed from mod.api
    let actions = [];
    if (Array.isArray(tier1?.actions) && tier1.actions.length > 0) {
      actions = normalizeDeclaredActions(tier1.actions, "explicit");
    } else if (Array.isArray(tier2?.actions) && tier2.actions.length > 0) {
      actions = normalizeDeclaredActions(tier2.actions, "manifest");
    } else {
      actions = sniffApiActions(mod.api);
    }

    // Quality settings priority: Tier 1 > Tier 2 > Tier 3 heuristic inference fallback
    const declaredQuality =
      Array.isArray(tier1?.qualitySettings) && tier1.qualitySettings.length > 0
        ? tier1.qualitySettings.map((rule) => ({ ...rule, source: "explicit" }))
        : Array.isArray(tier2?.qualitySettings) && tier2.qualitySettings.length > 0
          ? tier2.qualitySettings.map((rule) => ({ ...rule, source: "manifest" }))
          : [];
    const qualitySettings = inferQualitySettings(moduleSettings, declaredQuality);

    const sceneControlToolNames = mergeUniqueStrings(
      tier1?.sceneControlToolNames,
      tier2?.sceneControlToolNames
    );

    const conflictRules = [
      ...toArray(tier1?.conflictRules),
      ...toArray(tier2?.conflictRules)
    ];

    const { missingDependencies, optionalDependencies } = inspectDependencies(mod, allModulesMap);
    const active = Boolean(mod.active);
    const status = missingDependencies.length > 0 ? "missing-deps" : active ? "active" : "inactive";

    discovered.push({
      id: mod.id,
      title,
      shortName,
      shortNameKey,
      enShortName,
      description: (typeof tier1?.description === "string" ? tier1.description : mod.description) || "",
      version: (typeof tier1?.version === "string" && tier1.version) || mod.version || "0.0.0",
      active,
      installed: true,
      category,
      icon,
      accent,
      edition,
      discoveryTier: classification.tier,
      discoverySource: classification.source,
      discoveryReason: classification.reason,
      isCustomManaged: classification.isCustomManaged,
      compatibility: {
        minimum: mod.compatibility?.minimum ? String(mod.compatibility.minimum) : "",
        verified: mod.compatibility?.verified ? String(mod.compatibility.verified) : "",
        maximum: mod.compatibility?.maximum ? String(mod.compatibility.maximum) : ""
      },
      authors: extractAuthorNames(mod),
      url: mod.url || tier1?.url || "",
      manifest: mod.manifest || tier1?.manifest || "",
      download: mod.download || tier1?.download || "",
      readme: mod.readme || tier1?.readme || "",
      bugs: mod.bugs || tier1?.bugs || "",
      actions,
      qualitySettings,
      sceneControlToolNames,
      conflictRules,
      hasMcpHealthCheck: Boolean(typeof mod.api?.mcp?.healthCheck === "function"),
      missingDependencies,
      optionalDependencies,
      status,
      settingCount: moduleSettings.length
    });
  }

  // Include runtime-registered descriptors even if not present in the module manifest map
  for (const [id, tier1] of explicitMap.entries()) {
    if (handledIds.has(id)) continue;
    const virtualActive = tier1.active !== undefined ? Boolean(tier1.active) : true;
    if (!includeInactive && !virtualActive) continue;

    const category = inferCategory(tier1, tier1.category);
    const categoryMeta = CATEGORY_MAP[category] || CATEGORY_MAP[DEFAULT_CATEGORY_ID];
    const moduleSettings = getSettingsForModule(settingsByModule, id);
    const actions = Array.isArray(tier1.actions) && tier1.actions.length > 0
      ? normalizeDeclaredActions(tier1.actions, "explicit")
      : sniffApiActions(tier1.api);
    const qualitySettings = inferQualitySettings(
      moduleSettings,
      Array.isArray(tier1.qualitySettings)
        ? tier1.qualitySettings.map((rule) => ({ ...rule, source: "explicit" }))
        : []
    );

    discovered.push({
      id,
      title: tier1.title || id,
      shortName: tier1.shortName || deriveShortName(tier1.title || id, id),
      description: tier1.description || "",
      version: tier1.version || "0.0.0",
      active: virtualActive,
      installed: false,
      category,
      icon: tier1.icon || categoryMeta.icon,
      accent: tier1.accent || categoryMeta.accent,
      edition: tier1.edition || "public",
      discoveryTier: 1,
      discoverySource: "explicit",
      discoveryReason: "explicit-registration",
      isCustomManaged: customSet.has(id),
      compatibility: {
        minimum: tier1.compatibility?.minimum ? String(tier1.compatibility.minimum) : "",
        verified: tier1.compatibility?.verified ? String(tier1.compatibility.verified) : "",
        maximum: tier1.compatibility?.maximum ? String(tier1.compatibility.maximum) : ""
      },
      authors: extractAuthorNames(tier1),
      url: tier1.url || "",
      manifest: tier1.manifest || "",
      download: tier1.download || "",
      readme: tier1.readme || "",
      bugs: tier1.bugs || "",
      actions,
      qualitySettings,
      sceneControlToolNames: mergeUniqueStrings(tier1.sceneControlToolNames),
      conflictRules: toArray(tier1.conflictRules),
      hasMcpHealthCheck: Boolean(typeof tier1.api?.mcp?.healthCheck === "function"),
      missingDependencies: [],
      optionalDependencies: [],
      status: virtualActive ? "active" : "inactive",
      settingCount: moduleSettings.length
    });
  }

  // Deterministic ordering: category order -> nyahr-hub first -> active first -> id ascending
  discovered.sort((a, b) => {
    const orderA = CATEGORY_MAP[a.category]?.order ?? 999;
    const orderB = CATEGORY_MAP[b.category]?.order ?? 999;
    if (orderA !== orderB) return orderA - orderB;
    if (a.id === MODULE_ID && b.id !== MODULE_ID) return -1;
    if (b.id === MODULE_ID && a.id !== MODULE_ID) return 1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return discovered;
}
