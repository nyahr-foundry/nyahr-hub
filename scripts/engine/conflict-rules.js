/**
 * Known NYA Ecosystem Conflict Rules, Integration Advisories, and Sanitized
 * Markdown Diagnostics Report Formatter.
 *
 * Pure ESM: zero Foundry or DOM dependencies.
 */

import { compareSemver, parseSemver } from "./semver-catalog.js";
import { hubFormat, hubLocalize } from "../i18n.js";

const SEVERITY_ORDER = Object.freeze({
  error: 1,
  warning: 2,
  info: 3
});

export const DAMAGE_PIPELINE_SPECS = Object.freeze([
  Object.freeze({
    id: "nyahr-shields",
    defaultRole: "interceptor",
    defaultPhase: "shields",
    defaultWrapsApplyDamage: true
  }),
  Object.freeze({
    id: "nyahr-vehicles-mechs",
    defaultRole: "interceptor",
    defaultPhase: "armor",
    defaultWrapsApplyDamage: true
  }),
  Object.freeze({
    id: "nyahr-tactical-plates",
    defaultRole: "interceptor",
    defaultPhase: "plates",
    defaultWrapsApplyDamage: true
  }),
  Object.freeze({
    id: "nyahr-tactical-terrain",
    defaultRole: "caller-observer",
    defaultPhase: "terrain",
    defaultWrapsApplyDamage: false
  }),
  Object.freeze({
    id: "cluster-initiative",
    defaultRole: "post-overflow",
    defaultPhase: "overflow",
    defaultWrapsApplyDamage: true
  }),
  Object.freeze({
    id: "nyahr-stratagems",
    defaultRole: "caller",
    defaultPhase: "source",
    defaultWrapsApplyDamage: false
  })
]);

const DAMAGE_PIPELINE_MODULES = Object.freeze(DAMAGE_PIPELINE_SPECS.map((s) => s.id));

const LIB_WRAPPER_MODULES = Object.freeze([
  "nyahr-cinematic-view",
  "nyahr-tactical-terrain",
  "nyahr-vehicles-mechs",
  "cluster-initiative",
  "nyahr-focus-cap",
  "nyahr-shields"
]);

/**
 * Convert Map/Collection/Set/Array/Object into a flat array.
 * @param {any} input
 * @returns {any[]}
 */
function toArray(input) {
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
 * Check if a module ID is installed and active in the provided module map.
 * @param {Map<string, Record<string, any>>} moduleMap
 * @param {string} id
 * @returns {boolean}
 */
function isActive(moduleMap, id) {
  return Boolean(moduleMap.get(id)?.active);
}

/**
 * Check if a module ID is installed and active via case-insensitive ID matching.
 * @param {Map<string, Record<string, any>>} moduleMap
 * @param {string} targetId
 * @returns {string | null}
 */
function findActiveCaseInsensitive(moduleMap, targetId) {
  const lower = targetId.toLowerCase();
  for (const mod of moduleMap.values()) {
    if (mod.active && mod.id.toLowerCase() === lower) {
      return mod.id;
    }
  }
  return null;
}

/**
 * Build a lookup map of `moduleId -> damagePipeline` from provided health audit rows
 * or explicit map/object.
 * @param {any} damagePipelineByModule
 * @param {any} healthResults
 * @returns {Map<string, Record<string, any>>}
 */
function buildDamagePipelineLookup(damagePipelineByModule, healthResults) {
  const map = new Map();
  if (damagePipelineByModule instanceof Map) {
    for (const [id, dp] of damagePipelineByModule.entries()) {
      if (id && dp && typeof dp === "object") map.set(String(id), dp);
    }
  } else if (damagePipelineByModule && typeof damagePipelineByModule === "object") {
    for (const [id, dp] of Object.entries(damagePipelineByModule)) {
      if (id && dp && typeof dp === "object") map.set(String(id), dp);
    }
  }

  for (const row of toArray(healthResults)) {
    if (!row || typeof row !== "object") continue;
    const id = String(row.moduleId || row.id || "").trim();
    const dp = row.damagePipeline ?? row.raw?.damagePipeline ?? null;
    if (id && dp && typeof dp === "object" && !map.has(id)) {
      map.set(id, dp);
    }
  }
  return map;
}

/**
 * Resolve standard `damagePipeline` telemetry for an active pipeline participant.
 * Supports:
 *   1. Pre-collected audit/context map (`damagePipelineMap`)
 *   2. Direct `mod.damagePipeline` property
 *   3. Synchronous `mod.api.mcp.healthCheck().damagePipeline` (gracefully skips async Promises)
 *
 * @param {string} moduleId
 * @param {Map<string, Record<string, any>>} allModulesMap
 * @param {Map<string, Record<string, any>>} damagePipelineMap
 * @returns {Record<string, any> | null}
 */
function resolveModuleDamagePipeline(moduleId, allModulesMap, damagePipelineMap) {
  if (damagePipelineMap.has(moduleId)) {
    return damagePipelineMap.get(moduleId);
  }
  const mod = allModulesMap.get(moduleId);
  if (!mod || typeof mod !== "object") return null;

  if (mod.damagePipeline && typeof mod.damagePipeline === "object") {
    return mod.damagePipeline;
  }

  const healthCheckFn = mod.api?.mcp?.healthCheck;
  if (typeof healthCheckFn === "function") {
    try {
      const payload = healthCheckFn.call(mod.api.mcp);
      if (payload && typeof payload.then === "function") {
        if (typeof payload.catch === "function") payload.catch(() => {});
        return null;
      }
      if (
        payload &&
        typeof payload === "object" &&
        payload.damagePipeline &&
        typeof payload.damagePipeline === "object"
      ) {
        return payload.damagePipeline;
      }
    } catch {
      /* isolate faulty sibling healthCheck */
    }
  }

  return null;
}

/**
 * Built-in NYA ecosystem conflict & integration rule table.
 * Each rule exposes metadata (`id`, `severity`, `category`, `title`) and an `evaluate(ctx)` function.
 */
export const BUILTIN_CONFLICT_RULES = Object.freeze([
  Object.freeze({
    id: "enhanced-inventory-vs-nyahr-tactical-inventory",
    severity: "error",
    category: "conflict",
    title: "Legacy enhanced-inventory conflicts with nyahr-tactical-inventory",
    evaluate({ allModulesMap, i18n }) {
      if (isActive(allModulesMap, "enhanced-inventory") && isActive(allModulesMap, "nyahr-tactical-inventory")) {
        return {
          id: "enhanced-inventory-vs-nyahr-tactical-inventory",
          severity: "error",
          category: "conflict",
          title: hubLocalize(
            "NYAHR_HUB.Conflicts.EnhancedInventory.Title",
            "Inventory module conflict: enhanced-inventory and nyahr-tactical-inventory both active",
            i18n
          ),
          message: hubLocalize(
            "NYAHR_HUB.Conflicts.EnhancedInventory.Message",
            "Legacy enhanced-inventory and nyahr-tactical-inventory are both active. Both take over actor inventory and container DOM, causing duplicate rendering or drag-and-drop glitches.",
            i18n
          ),
          recommendation: hubLocalize(
            "NYAHR_HUB.Conflicts.EnhancedInventory.Recommendation",
            "Disable legacy enhanced-inventory and keep only nyahr-tactical-inventory as the unified grid inventory engine.",
            i18n
          ),
          involvedModules: ["enhanced-inventory", "nyahr-tactical-inventory"]
        };
      }
      return null;
    }
  }),

  Object.freeze({
    id: "wall-height-vs-nyahr-tactical-terrain",
    severity: "error",
    category: "conflict",
    title: "Legacy wall-height conflicts with nyahr-tactical-terrain",
    evaluate({ allModulesMap, i18n }) {
      if (isActive(allModulesMap, "wall-height") && isActive(allModulesMap, "nyahr-tactical-terrain")) {
        return {
          id: "wall-height-vs-nyahr-tactical-terrain",
          severity: "error",
          category: "conflict",
          title: hubLocalize(
            "NYAHR_HUB.Conflicts.WallHeight.Title",
            "Wall height conflict: legacy wall-height and nyahr-tactical-terrain both active",
            i18n
          ),
          message: hubLocalize(
            "NYAHR_HUB.Conflicts.WallHeight.Message",
            "nyahr-tactical-terrain natively integrates Foundry v14 wall height capabilities via libWrapper. Running legacy wall-height alongside it causes elevation and cover checks to overwrite each other.",
            i18n
          ),
          recommendation: hubLocalize(
            "NYAHR_HUB.Conflicts.WallHeight.Recommendation",
            "Disable legacy wall-height immediately and keep only nyahr-tactical-terrain active.",
            i18n
          ),
          involvedModules: ["wall-height", "nyahr-tactical-terrain"]
        };
      }
      return null;
    }
  }),



  Object.freeze({
    id: "legacy-rideable-coexistence",
    severity: "warning",
    category: "conflict",
    title: "Upstream Rideable active alongside nyahr-rideable",
    evaluate({ allModulesMap, i18n }) {
      const legacyId = findActiveCaseInsensitive(allModulesMap, "rideable");
      if (legacyId && isActive(allModulesMap, "nyahr-rideable")) {
        return {
          id: "legacy-rideable-coexistence",
          severity: "warning",
          category: "conflict",
          title: hubLocalize(
            "NYAHR_HUB.Conflicts.LegacyRideable.Title",
            "Duplicate mount module: upstream Rideable and nyahr-rideable both active",
            i18n
          ),
          message: hubLocalize(
            "NYAHR_HUB.Conflicts.LegacyRideable.Message",
            "nyahr-rideable is data-compatible with Rideable and provides O(1) zero-latency mount sync. Enabling both may cause double rider coordinate updates.",
            i18n
          ),
          recommendation: hubLocalize(
            "NYAHR_HUB.Conflicts.LegacyRideable.Recommendation",
            "Disable upstream Rideable and keep only nyahr-rideable active.",
            i18n
          ),
          involvedModules: [legacyId, "nyahr-rideable"]
        };
      }
      return null;
    }
  }),

  Object.freeze({
    id: "missing-lib-wrapper",
    severity: "warning",
    category: "dependency",
    title: "Missing or inactive lib-wrapper for NYA hook wrappers",
    evaluate({ allModulesMap, discoveredModules, i18n }) {
      if (isActive(allModulesMap, "lib-wrapper")) return null;

      const requiring = [];
      const optionalUsers = [];

      for (const mod of discoveredModules) {
        if (!mod.active) continue;
        const missingReq = (mod.missingDependencies || []).some((d) => d.id === "lib-wrapper");
        if (missingReq) {
          requiring.push(mod.id);
        } else if (
          (mod.optionalDependencies || []).some((d) => d.id === "lib-wrapper") ||
          LIB_WRAPPER_MODULES.includes(mod.id)
        ) {
          optionalUsers.push(mod.id);
        }
      }

      if (requiring.length === 0 && optionalUsers.length === 0) return null;

      const installed = allModulesMap.has("lib-wrapper");
      const severity = requiring.length > 0 ? "error" : "warning";
      const involved = Array.from(new Set(["lib-wrapper", ...requiring, ...optionalUsers]));
      const stateLabel = installed
        ? hubLocalize("NYAHR_HUB.Conflicts.MissingLibWrapper.StateInactive", "inactive", i18n)
        : hubLocalize("NYAHR_HUB.Conflicts.MissingLibWrapper.StateNotInstalled", "not installed", i18n);

      return {
        id: "missing-lib-wrapper",
        severity,
        category: "dependency",
        title: installed
          ? hubLocalize("NYAHR_HUB.Conflicts.MissingLibWrapper.TitleInactive", "Required library inactive: lib-wrapper", i18n)
          : hubLocalize("NYAHR_HUB.Conflicts.MissingLibWrapper.TitleNotInstalled", "Required library missing: lib-wrapper", i18n),
        message:
          requiring.length > 0
            ? hubFormat(
                "NYAHR_HUB.Conflicts.MissingLibWrapper.MessageRequired",
                { modules: requiring.join(", "), state: stateLabel },
                "Active NYAHR module(s) ({modules}) require lib-wrapper, but it is currently {state}.",
                i18n
              )
            : hubFormat(
                "NYAHR_HUB.Conflicts.MissingLibWrapper.MessageOptional",
                { modules: optionalUsers.join(", "), state: stateLabel },
                "Active NYAHR module(s) ({modules}) recommend lib-wrapper for safe method wrapping, but it is currently {state}.",
                i18n
              ),
        recommendation: installed
          ? hubLocalize(
              "NYAHR_HUB.Conflicts.MissingLibWrapper.RecommendationEnable",
              "Enable lib-wrapper in Module Management and reload the world.",
              i18n
            )
          : hubLocalize(
              "NYAHR_HUB.Conflicts.MissingLibWrapper.RecommendationInstall",
              "Install and enable the official lib-wrapper module to ensure safe low-level hook chaining.",
              i18n
            ),
        involvedModules: involved
      };
    }
  }),

  Object.freeze({
    id: "missing-optional-socketlib",
    severity: "info",
    category: "dependency",
    title: "Optional socketlib is not active",
    evaluate({ allModulesMap, discoveredModules, i18n }) {
      if (isActive(allModulesMap, "socketlib")) return null;
      const activeNya = discoveredModules.filter((m) => m.active);
      if (activeNya.length === 0) return null;

      const explicitlyOptional = activeNya.filter((m) =>
        (m.optionalDependencies || []).some((d) => d.id === "socketlib")
      );
      if (explicitlyOptional.length === 0 && activeNya.length < 2) return null;

      const installed = allModulesMap.has("socketlib");
      return {
        id: "missing-optional-socketlib",
        severity: "info",
        category: "dependency",
        title: installed
          ? hubLocalize("NYAHR_HUB.Conflicts.MissingSocketlib.TitleInactive", "Optional collaboration library inactive: socketlib", i18n)
          : hubLocalize("NYAHR_HUB.Conflicts.MissingSocketlib.TitleNotInstalled", "Recommended optional library missing: socketlib", i18n),
        message: hubLocalize(
          "NYAHR_HUB.Conflicts.MissingSocketlib.Message",
          "socketlib is not active. NYAHR modules automatically fall back to Foundry native game.socket, though socketlib provides stronger GM-player RPC confirmation.",
          i18n
        ),
        recommendation: installed
          ? hubLocalize(
              "NYAHR_HUB.Conflicts.MissingSocketlib.RecommendationEnable",
              "Enable socketlib in Module Management for more reliable multiplayer RPC.",
              i18n
            )
          : hubLocalize(
              "NYAHR_HUB.Conflicts.MissingSocketlib.RecommendationInstall",
              "Install and enable socketlib for more reliable multiplayer synchronization.",
              i18n
            ),
        involvedModules: ["socketlib", ...explicitlyOptional.map((m) => m.id)]
      };
    }
  }),

  Object.freeze({
    id: "levelsautocover-isolation-notice",
    severity: "info",
    category: "integration",
    title: "levelsautocover isolation hooks active",
    evaluate({ allModulesMap, i18n }) {
      if (!isActive(allModulesMap, "levelsautocover")) return null;
      const partners = ["nyahr-shields", "nyahr-tactical-terrain"].filter((id) => isActive(allModulesMap, id));
      if (partners.length === 0) return null;

      return {
        id: "levelsautocover-isolation-notice",
        severity: "info",
        category: "integration",
        title: hubLocalize(
          "NYAHR_HUB.Conflicts.LevelsAutoCover.Title",
          "Cover isolation integration active: levelsautocover",
          i18n
        ),
        message: hubFormat(
          "NYAHR_HUB.Conflicts.LevelsAutoCover.Message",
          { partners: partners.join(", ") },
          "Detected levelsautocover running alongside {partners}. NYAHR levelsautocover.preCompute isolation hooks are active to distinguish energy shields and tactical terrain walls.",
          i18n
        ),
        recommendation: hubLocalize(
          "NYAHR_HUB.Conflicts.LevelsAutoCover.Recommendation",
          "Normal cooperative advisory. If cover resolution behaves unexpectedly, inspect the preCompute isolation hook first.",
          i18n
        ),
        involvedModules: ["levelsautocover", ...partners]
      };
    }
  }),

  Object.freeze({
    id: "dual-control-consolidation-check",
    severity: "info",
    category: "integration",
    title: "nyahr-hub control consolidation yield active for nyahr-tactical-ui",
    evaluate({ allModulesMap, consolidatingControls, i18n }) {
      if (!consolidatingControls) return null;
      if (!isActive(allModulesMap, "nyahr-tactical-ui")) return null;

      return {
        id: "dual-control-consolidation-check",
        severity: "info",
        category: "integration",
        title: hubLocalize(
          "NYAHR_HUB.Conflicts.ControlConsolidation.Title",
          "Sidebar control consolidation handoff active: nyahr-hub leads",
          i18n
        ),
        message: hubLocalize(
          "NYAHR_HUB.Conflicts.ControlConsolidation.Message",
          "nyahr-hub scene control consolidation is enabled; nyahr-tactical-ui automatically yields via isHubConsolidatingControls() to prevent duplicate control sweeping.",
          i18n
        ),
        recommendation: hubLocalize(
          "NYAHR_HUB.Conflicts.ControlConsolidation.Recommendation",
          "To switch back to nyahr-tactical-ui's native nyahr-command deck, simply disable nyahr-hub scene control consolidation.",
          i18n
        ),
        involvedModules: ["nyahr-hub", "nyahr-tactical-ui"]
      };
    }
  }),

  Object.freeze({
    id: "apply-damage-chain-density",
    severity: "info",
    category: "integration",
    title: "Multi-module damage interception chain active",
    evaluate({ allModulesMap, damagePipelineMap, i18n }) {
      const activeSpecs = DAMAGE_PIPELINE_SPECS.filter((spec) => isActive(allModulesMap, spec.id));
      if (activeSpecs.length === 0) return null;

      const interceptors = [];
      const observers = [];
      const alignedInterceptors = [];
      const legacyInterceptors = [];
      const misconfigured = [];

      const labelUnregistered = hubLocalize("NYAHR_HUB.Conflicts.DamagePipeline.IssueUnregistered", "not registered", i18n);
      const labelNoPhase = hubLocalize("NYAHR_HUB.Conflicts.DamagePipeline.IssueNoPhaseGuard", "missing phase guard", i18n);
      const labelNoReentrancy = hubLocalize("NYAHR_HUB.Conflicts.DamagePipeline.IssueNoReentrancyGuard", "missing reentrancy guard", i18n);
      const noneLabel = hubLocalize("NYAHR_HUB.Conflicts.DamagePipeline.NoneLabel", "none", i18n);

      for (const spec of activeSpecs) {
        const dp = resolveModuleDamagePipeline(spec.id, allModulesMap, damagePipelineMap);
        const wrapsApplyDamage =
          dp && typeof dp.wrapsApplyDamage === "boolean"
            ? dp.wrapsApplyDamage
            : spec.defaultWrapsApplyDamage;

        if (wrapsApplyDamage) {
          interceptors.push(spec.id);
          if (!dp) {
            legacyInterceptors.push(spec.id);
          } else {
            const reasons = [];
            if (dp.registered !== true) reasons.push(labelUnregistered);
            if (dp.supportsPhaseGuard !== true) reasons.push(labelNoPhase);
            if (dp.supportsReentrancyGuard !== true) reasons.push(labelNoReentrancy);

            if (reasons.length > 0) {
              misconfigured.push({ id: spec.id, reasons });
            } else {
              alignedInterceptors.push(spec.id);
            }
          }
        } else {
          observers.push(spec.id);
          if (dp) {
            const reasons = [];
            if (dp.registered === false) reasons.push(labelUnregistered);
            if (dp.supportsPhaseGuard === false) reasons.push(labelNoPhase);
            if (dp.supportsReentrancyGuard === false) reasons.push(labelNoReentrancy);
            if (reasons.length > 0) {
              misconfigured.push({ id: spec.id, reasons });
            }
          }
        }
      }

      // Trigger when 3+ pipeline participants are active (preserving historical behavior)
      // OR whenever any active member reports an explicit guard/registration failure.
      if (activeSpecs.length < 3 && misconfigured.length === 0) {
        return null;
      }

      const activeParticipants = activeSpecs.map((s) => s.id);
      const interceptorList = interceptors.length > 0 ? interceptors.join(" -> ") : noneLabel;
      const observerList = observers.length > 0 ? observers.join(", ") : noneLabel;

      if (misconfigured.length > 0) {
        const issueSummary = misconfigured
          .map((item) => `${item.id} (${item.reasons.join(", ")})`)
          .join("; ");
        return {
          id: "apply-damage-chain-density",
          severity: "warning",
          category: "integration",
          title: hubFormat(
            "NYAHR_HUB.Conflicts.DamagePipeline.TitleWarning",
            { issueCount: misconfigured.length },
            "Damage pipeline guard warning: {issueCount} member(s) missing phase or reentrancy protection",
            i18n
          ),
          message: hubFormat(
            "NYAHR_HUB.Conflicts.DamagePipeline.MessageWarning",
            { interceptorList, observerList, issues: issueSummary },
            "Real applyDamage interceptors: {interceptorList}; callers/observers: {observerList}. Guard issues detected: {issues}.",
            i18n
          ),
          recommendation: hubLocalize(
            "NYAHR_HUB.Conflicts.DamagePipeline.RecommendationWarning",
            "Verify libWrapper registration and ensure each active applyDamage interceptor reports registered, supportsPhaseGuard, and supportsReentrancyGuard before combat.",
            i18n
          ),
          involvedModules: activeParticipants,
          damagePipeline: {
            status: "warning",
            aligned: false,
            interceptors,
            observers,
            alignedInterceptors,
            legacyInterceptors,
            misconfigured
          }
        };
      }

      if (legacyInterceptors.length === 0) {
        return {
          id: "apply-damage-chain-density",
          severity: "info",
          category: "integration",
          title: hubFormat(
            "NYAHR_HUB.Conflicts.DamagePipeline.TitleAligned",
            { interceptors: interceptors.length, observers: observers.length },
            "Damage pipeline contract aligned ({interceptors} interceptors, {observers} callers/observers)",
            i18n
          ),
          message: hubFormat(
            "NYAHR_HUB.Conflicts.DamagePipeline.MessageAligned",
            { interceptorList, observerList },
            "Active applyDamage interceptors ({interceptorList}) report registered phase and reentrancy guards; callers/observers ({observerList}) do not wrap applyDamage. Canonical phase order: shields -> armor -> plates -> hp -> overflow.",
            i18n
          ),
          recommendation: hubLocalize(
            "NYAHR_HUB.Conflicts.DamagePipeline.RecommendationAligned",
            "Cross-module damage pipeline contract is aligned; no action required.",
            i18n
          ),
          involvedModules: activeParticipants,
          damagePipeline: {
            status: "aligned",
            aligned: true,
            interceptors,
            observers,
            alignedInterceptors,
            legacyInterceptors,
            misconfigured: []
          }
        };
      }

      return {
        id: "apply-damage-chain-density",
        severity: "info",
        category: "integration",
        title: hubFormat(
          "NYAHR_HUB.Conflicts.DamagePipeline.TitleFallback",
          { interceptors: interceptors.length, observers: observers.length },
          "Damage interception chain monitor ({interceptors} interceptors, {observers} callers/observers)",
          i18n
        ),
        message: hubFormat(
          "NYAHR_HUB.Conflicts.DamagePipeline.MessageFallback",
          {
            interceptorList,
            observerList,
            pendingList: legacyInterceptors.join(", ")
          },
          "Real applyDamage interceptors: {interceptorList}; callers/observers: {observerList}. Pending damagePipeline telemetry from: {pendingList}. Canonical phase order: shields -> armor -> plates -> hp -> overflow.",
          i18n
        ),
        recommendation: hubLocalize(
          "NYAHR_HUB.Conflicts.DamagePipeline.RecommendationFallback",
          "Run Ecosystem Health Audit or update legacy modules to verify phase and reentrancy guards.",
          i18n
        ),
        involvedModules: activeParticipants,
        damagePipeline: {
          status: "legacy-fallback",
          aligned: false,
          interceptors,
          observers,
          alignedInterceptors,
          legacyInterceptors,
          misconfigured: []
        }
      };
    }
  }),

  Object.freeze({
    id: "missing-required-dependencies",
    severity: "error",
    category: "dependency",
    title: "Active NYA module has missing required dependencies",
    evaluate({ discoveredModules, i18n }) {
      const broken = [];
      const involved = new Set();

      for (const mod of discoveredModules) {
        if (!mod.active) continue;
        const missing = (mod.missingDependencies || []).filter((d) => d.id !== "lib-wrapper");
        if (missing.length > 0) {
          broken.push(
            hubFormat(
              "NYAHR_HUB.Conflicts.MissingRequiredDeps.EntryFormat",
              {
                moduleId: mod.id,
                deps: missing.map((d) => `${d.id}(${d.reason})`).join(", ")
              },
              "{moduleId} missing [{deps}]",
              i18n
            )
          );
          involved.add(mod.id);
          for (const dep of missing) involved.add(dep.id);
        }
      }

      if (broken.length === 0) return null;

      return {
        id: "missing-required-dependencies",
        severity: "error",
        category: "dependency",
        title: hubLocalize(
          "NYAHR_HUB.Conflicts.MissingRequiredDeps.Title",
          "Active NYAHR modules have missing or inactive required dependencies",
          i18n
        ),
        message: hubFormat(
          "NYAHR_HUB.Conflicts.MissingRequiredDeps.Message",
          { details: broken.join("; ") },
          "The following active NYAHR modules have missing prerequisites: {details}.",
          i18n
        ),
        recommendation: hubLocalize(
          "NYAHR_HUB.Conflicts.MissingRequiredDeps.Recommendation",
          "Install and enable the required prerequisite modules before using these features.",
          i18n
        ),
        involvedModules: Array.from(involved)
      };
    }
  }),

  Object.freeze({
    id: "foundry-compatibility-mismatch",
    severity: "warning",
    category: "compatibility",
    title: "Foundry VTT compatibility range warning",
    evaluate({ discoveredModules, foundryVersion, i18n }) {
      const current = parseSemver(foundryVersion);
      if (!current) return null;

      const mismatched = [];
      for (const mod of discoveredModules) {
        if (!mod.active || !mod.compatibility) continue;
        const min = parseSemver(mod.compatibility.minimum);
        const max = parseSemver(mod.compatibility.maximum);

        if (min && compareSemver(foundryVersion, mod.compatibility.minimum) < 0) {
          mismatched.push(`${mod.id} (min ${mod.compatibility.minimum})`);
        } else if (max && current.major > max.major) {
          mismatched.push(`${mod.id} (max ${mod.compatibility.maximum})`);
        }
      }

      if (mismatched.length === 0) return null;

      return {
        id: "foundry-compatibility-mismatch",
        severity: "warning",
        category: "compatibility",
        title: hubFormat(
          "NYAHR_HUB.Conflicts.CompatMismatch.Title",
          { version: foundryVersion },
          "Foundry VTT compatibility warning (current v{version})",
          i18n
        ),
        message: hubFormat(
          "NYAHR_HUB.Conflicts.CompatMismatch.Message",
          { modules: mismatched.join(", ") },
          "The following active modules declare compatibility ranges outside the current Foundry version: {modules}.",
          i18n
        ),
        recommendation: hubLocalize(
          "NYAHR_HUB.Conflicts.CompatMismatch.Recommendation",
          "Check the Catalog & Updates tab to upgrade to a release verified for your Foundry version.",
          i18n
        ),
        involvedModules: mismatched.map((entry) => entry.split(" ")[0])
      };
    }
  })
]);

/**
 * Evaluate declarative conflict rules provided by individual modules (Tier 1 / Tier 2).
 * @param {Array<Record<string, any>>} discoveredModules
 * @param {Map<string, Record<string, any>>} allModulesMap
 * @param {any} [i18n]
 * @returns {Array<object>}
 */
function evaluateModuleDeclaredRules(discoveredModules, allModulesMap, i18n = null) {
  const findings = [];
  for (const mod of discoveredModules) {
    if (!mod.active || !Array.isArray(mod.conflictRules)) continue;
    for (let i = 0; i < mod.conflictRules.length; i += 1) {
      const rule = mod.conflictRules[i];
      if (!rule || typeof rule !== "object") continue;

      if (typeof rule.evaluate === "function") {
        try {
          const res = rule.evaluate({ allModulesMap, discoveredModules, ownerModule: mod, i18n });
          if (res) findings.push(res);
        } catch {
          /* isolate faulty custom rule */
        }
        continue;
      }

      const conflictsWith = toArray(rule.conflictsWith).filter((id) => typeof id === "string" && isActive(allModulesMap, id));
      if (conflictsWith.length > 0) {
        const conflictsText = conflictsWith.join(", ");
        findings.push({
          id: rule.id || `custom-conflict-${mod.id}-${i}`,
          severity: SEVERITY_ORDER[rule.severity] ? rule.severity : "warning",
          category: "conflict",
          title:
            rule.title ||
            hubFormat(
              "NYAHR_HUB.Conflicts.CustomConflict.Title",
              { moduleId: mod.id, conflicts: conflictsText },
              "Module conflict warning: {moduleId} with {conflicts}",
              i18n
            ),
          message:
            rule.message ||
            hubFormat(
              "NYAHR_HUB.Conflicts.CustomConflict.Message",
              { moduleId: mod.id, conflicts: conflictsText },
              "{moduleId} declares incompatibility with {conflicts}.",
              i18n
            ),
          recommendation:
            rule.recommendation ||
            hubLocalize(
              "NYAHR_HUB.Conflicts.CustomConflict.Recommendation",
              "Disable one of the conflicting modules.",
              i18n
            ),
          involvedModules: [mod.id, ...conflictsWith]
        });
      }
    }
  }
  return findings;
}

/**
 * Evaluate built-in and module-declared conflict/integration rules across the workspace.
 *
 * @param {object} [context]
 * @param {Iterable<any> | Map<string, any> | Record<string, any>} [context.allModules]
 * @param {Array<Record<string, any>>} [context.discoveredModules]
 * @param {string} [context.foundryVersion]
 * @param {string} [context.systemId]
 * @param {string} [context.systemVersion]
 * @param {boolean} [context.consolidatingControls]
 * @param {Map<string, any> | Record<string, any>} [context.damagePipelineByModule]
 * @param {Array<Record<string, any>>} [context.healthResults]
 * @param {any} [context.i18n]
 * @param {Array<object>} [context.extraRules]
 * @returns {{ findings: Array<object>, summary: { total: number, errors: number, warnings: number, infos: number, ok: boolean } }}
 */
export function evaluateEcosystemConflicts(context = {}) {
  const allModulesMap = new Map();
  for (const mod of toArray(context.allModules)) {
    if (mod && typeof mod.id === "string" && mod.id.trim()) {
      allModulesMap.set(mod.id.trim(), mod);
    }
  }

  const discoveredModules = Array.isArray(context.discoveredModules)
    ? context.discoveredModules
    : Array.from(allModulesMap.values()).filter(
        (m) => m.id.startsWith("nyahr-") || Boolean(m.flags?.nyahrHub)
      );

  // Ensure discovered modules are also represented in allModulesMap if caller only passed discoveredModules
  for (const mod of discoveredModules) {
    if (mod?.id && !allModulesMap.has(mod.id)) {
      allModulesMap.set(mod.id, mod);
    }
  }

  const damagePipelineMap = buildDamagePipelineLookup(
    context.damagePipelineByModule,
    context.healthResults
  );

  const evalContext = {
    allModulesMap,
    discoveredModules,
    foundryVersion: context.foundryVersion || "",
    systemId: context.systemId || "",
    systemVersion: context.systemVersion || "",
    consolidatingControls: Boolean(context.consolidatingControls),
    damagePipelineMap,
    i18n: context.i18n ?? null
  };

  const rawFindings = [];
  const rulesToRun = [...BUILTIN_CONFLICT_RULES, ...toArray(context.extraRules)];

  for (const rule of rulesToRun) {
    if (!rule || typeof rule.evaluate !== "function") continue;
    try {
      const output = rule.evaluate(evalContext);
      if (Array.isArray(output)) {
        for (const item of output) {
          if (item && typeof item === "object") rawFindings.push(item);
        }
      } else if (output && typeof output === "object") {
        rawFindings.push(output);
      }
    } catch {
      /* isolate faulty rule */
    }
  }

  rawFindings.push(...evaluateModuleDeclaredRules(discoveredModules, allModulesMap, evalContext.i18n));

  // Deduplicate by finding ID
  const deduped = new Map();
  for (const item of rawFindings) {
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `finding-${deduped.size}`;
    if (deduped.has(id)) continue;
    const severity = SEVERITY_ORDER[item.severity] ? item.severity : "info";
    const normalized = {
      id,
      severity,
      category: item.category || "conflict",
      title: item.title || id,
      message: item.message || "",
      recommendation: item.recommendation || "",
      involvedModules: Array.isArray(item.involvedModules) ? [...new Set(item.involvedModules)] : []
    };
    if (item.damagePipeline && typeof item.damagePipeline === "object") {
      normalized.damagePipeline = item.damagePipeline;
    }
    deduped.set(id, normalized);
  }

  const findings = Array.from(deduped.values()).sort((a, b) => {
    const rankA = SEVERITY_ORDER[a.severity] ?? 99;
    const rankB = SEVERITY_ORDER[b.severity] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return a.id.localeCompare(b.id);
  });

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  const infos = findings.filter((f) => f.severity === "info").length;

  return {
    findings,
    summary: {
      total: findings.length,
      errors,
      warnings,
      infos,
      ok: errors === 0
    }
  };
}

/**
 * Redact local filesystem paths, IP addresses, emails, and auth secrets from text.
 * @param {any} input
 * @returns {string}
 */
function sanitizeText(input) {
  if (input === null || input === undefined) return "";
  let text = String(input);

  // Redact Windows user and workspace drive absolute paths
  text = text.replace(/[A-Za-z]:\\(?:Users|Documents and Settings|AI WORK|Program Files|AppData)[^\s"'`<>|)]*/gi, "<REDACTED_LOCAL_PATH>");
  text = text.replace(/[A-Za-z]:\/(?:Users|AI WORK|Program Files|AppData)[^\s"'`<>|)]*/gi, "<REDACTED_LOCAL_PATH>");

  // Redact Unix home paths
  text = text.replace(/(?:\/Users\/|\/home\/)[^\s"'`<>|)]+/g, "<REDACTED_LOCAL_PATH>");

  // Redact auth secrets / API tokens / Bearer headers
  text = text.replace(/\b(ghp_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9]{16,})\b/g, "<REDACTED_SECRET>");
  text = text.replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1<REDACTED_SECRET>");
  text = text.replace(/((?:api[_-]?key|token|secret|password)\s*[:=]\s*)([^\s,;'"`]+)/gi, "$1<REDACTED_SECRET>");

  // Redact emails
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "<REDACTED_EMAIL>");

  // Redact IPv4 addresses
  text = text.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<REDACTED_IP>");

  return text;
}

/**
 * Escape Markdown table cell pipes and newlines.
 * @param {any} value
 * @returns {string}
 */
function mdCell(value) {
  return sanitizeText(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

/**
 * Format an aggregated ecosystem health audit report into a clean, sanitized
 * Markdown report suitable for pasting into issue trackers or AI troubleshooting tools.
 *
 * @param {Record<string, any>} [auditReport]
 * @param {{ anonymizeWorld?: boolean }} [options]
 * @returns {string}
 */
export function formatDiagnosticsMarkdown(auditReport = {}, options = {}) {
  const anonymizeWorld = options.anonymizeWorld !== false;
  const env = auditReport.environment || {};
  const modules = Array.isArray(auditReport.modules) ? auditReport.modules : [];
  const conflicts = Array.isArray(auditReport.conflicts)
    ? auditReport.conflicts
    : Array.isArray(auditReport.conflicts?.findings)
      ? auditReport.conflicts.findings
      : [];

  const totalInstalled = modules.length;
  const totalActive = modules.filter((m) => m.active !== false).length;
  const totalTickers = modules.reduce((sum, m) => sum + (Number(m.activeTickers) || 0), 0);
  const totalWebgl = modules.reduce((sum, m) => sum + (Number(m.webglContexts) || 0), 0);
  const errorConflicts = conflicts.filter((c) => c.severity === "error").length;
  const warnConflicts = conflicts.filter((c) => c.severity === "warning").length;
  const unhealthyModules = modules.filter((m) => m.ok === false || m.error).length;

  const lines = [];
  lines.push("# NYAHR Ecosystem Diagnostics Report");
  lines.push("");
  lines.push("## Environment Summary");
  lines.push(`- Generated At: ${sanitizeText(auditReport.timestamp || new Date().toISOString())}`);
  lines.push(`- Foundry VTT: ${sanitizeText(env.foundryVersion || "unknown")}`);
  lines.push(`- Game System: ${sanitizeText(env.systemId || "unknown")} (${sanitizeText(env.systemVersion || "unknown")})`);
  lines.push(`- Hub Version: ${sanitizeText(env.hubVersion || "1.0.1")}`);
  lines.push(`- World: ${anonymizeWorld ? "<REDACTED_WORLD>" : sanitizeText(env.worldName || "unknown")}`);
  lines.push(`- Active Quality Preset: ${sanitizeText(env.activeQualityPreset || "balanced")}`);
  lines.push(`- Control Consolidation: ${env.consolidatingControls ? "enabled" : "disabled"}`);
  lines.push("");

  lines.push("## Ecosystem KPIs");
  lines.push(`- Discovered NYA Modules: ${totalInstalled} (${totalActive} active)`);
  lines.push(`- Unhealthy / Failing Modules: ${unhealthyModules}`);
  lines.push(`- Conflicts: ${errorConflicts} errors, ${warnConflicts} warnings (${conflicts.length} total findings)`);
  lines.push(`- Reported Active Tickers: ${totalTickers}`);
  lines.push(`- Reported WebGL Contexts: ${totalWebgl}`);
  lines.push("");

  lines.push("## Module Health Matrix");
  if (modules.length === 0) {
    lines.push("No ecosystem modules reported.");
  } else {
    lines.push("| Module ID | Version | Status | MCP Check | Active Tickers | WebGL Contexts | Warnings |");
    lines.push("| :--- | :---: | :---: | :---: | :---: | :---: | :--- |");
    for (const mod of modules) {
      const statusLabel = mod.error
        ? "ERROR"
        : mod.ok === false
          ? "DEGRADED"
          : mod.active === false
            ? "INACTIVE"
            : "OK";
      const mcpLabel = mod.hasMcpHealthCheck === false ? "N/A" : mod.error ? "THREW" : "PASS";
      const warningText = mod.error
        ? `Error: ${mod.error}`
        : Array.isArray(mod.warnings) && mod.warnings.length > 0
          ? mod.warnings.join("; ")
          : "-";

      lines.push(
        `| ${mdCell(mod.moduleId || mod.id)} | ${mdCell(mod.version || "0.0.0")} | ${statusLabel} | ${mcpLabel} | ${Number(mod.activeTickers) || 0} | ${Number(mod.webglContexts) || 0} | ${mdCell(warningText)} |`
      );
    }
  }
  lines.push("");

  lines.push("## Conflicts & Advisories");
  if (conflicts.length === 0) {
    lines.push("No conflicts or integration advisories detected.");
  } else {
    for (const finding of conflicts) {
      const tag = String(finding.severity || "info").toUpperCase();
      const involved =
        Array.isArray(finding.involvedModules) && finding.involvedModules.length > 0
          ? ` [${finding.involvedModules.join(", ")}]`
          : "";
      lines.push(`- **[${tag}]** ${sanitizeText(finding.title)}${involved}`);
      if (finding.message) {
        lines.push(`  - Detail: ${sanitizeText(finding.message)}`);
      }
      if (finding.recommendation) {
        lines.push(`  - Recommendation: ${sanitizeText(finding.recommendation)}`);
      }
    }
  }
  lines.push("");

  return lines.join("\n");
}
