/**
 * NYAHR Hub — Parallel Ecosystem Health Aggregator & Conflict Diagnostics Service
 *
 * Concurrently executes `api.mcp.healthCheck()` across all active discovered NYA
 * modules with strict per-module error & timeout isolation, runs ecosystem conflict
 * rules across all installed modules, and generates sanitized Markdown reports.
 */

import { MODULE_ID, SETTINGS_KEYS } from "../constants.js";
import {
  compareSemver,
  evaluateEcosystemConflicts,
  formatDiagnosticsMarkdown,
  parseSemver
} from "../engine/index.js";
import { readHubSetting } from "../settings.js";
import { hubFormat, hubLocalize } from "../i18n.js";

const DEFAULT_CHECK_TIMEOUT_MS = 3000;

function evaluateCompatibility(compat, foundryVersion, i18n = null) {
  const min = compat?.minimum ? String(compat.minimum) : "";
  const verified = compat?.verified ? String(compat.verified) : "";
  const max = compat?.maximum ? String(compat.maximum) : "";

  if (!min && !verified && !max) {
    return {
      ok: true,
      label: hubLocalize("NYAHR_HUB.Compat.Undeclared", "Undeclared", i18n),
      minimum: "",
      verified: "",
      maximum: ""
    };
  }

  const current = parseSemver(foundryVersion);
  if (current) {
    const minVer = parseSemver(min);
    const maxVer = parseSemver(max);
    if (minVer && compareSemver(foundryVersion, min) < 0) {
      return {
        ok: false,
        label: hubFormat("NYAHR_HUB.Compat.RequiresMin", { min }, "Requires >= v{min}", i18n),
        message: `Requires Foundry v${min} or newer (current v${foundryVersion})`,
        minimum: min,
        verified,
        maximum: max
      };
    }
    if (maxVer && current.major > maxVer.major) {
      return {
        ok: false,
        label: hubFormat("NYAHR_HUB.Compat.MaxVersion", { max }, "Max v{max}", i18n),
        message: `Maximum declared Foundry v${max} (current v${foundryVersion})`,
        minimum: min,
        verified,
        maximum: max
      };
    }
  }

  return {
    ok: true,
    label: verified
      ? `v${verified}`
      : min
        ? `>= v${min}`
        : hubLocalize("NYAHR_HUB.Compat.Declared", "Declared", i18n),
    minimum: min,
    verified,
    maximum: max
  };
}

async function runCheckWithTimeout(fn, timeoutMs) {
  let timerId = null;
  try {
    const execPromise = Promise.resolve().then(() => fn());
    if (!timeoutMs || timeoutMs <= 0) {
      return await execPromise;
    }
    return await Promise.race([
      execPromise,
      new Promise((_, reject) => {
        timerId = setTimeout(() => {
          reject(new Error(`healthCheck() timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export class HealthAggregator {
  constructor({
    gameRef = null,
    getModules = () => [],
    getModuleApi = null,
    getExtraConflictRules = () => [],
    isConsolidatingControls = () => false,
    timeoutMs = DEFAULT_CHECK_TIMEOUT_MS
  } = {}) {
    this._gameRef = gameRef;
    this._getModules = getModules;
    this._getModuleApi = getModuleApi;
    this._getExtraConflictRules = getExtraConflictRules;
    this._isConsolidatingControls = isConsolidatingControls;
    this._timeoutMs = timeoutMs;
    this._lastReport = null;
  }

  _game() {
    return this._gameRef || globalThis.game;
  }

  _getEnvironmentInfo() {
    const g = this._game();
    const foundryVersion = String(g?.version || (g?.release?.generation ? `${g.release.generation}.0` : "14.371"));
    const foundryGeneration = Number(g?.release?.generation ?? parseSemver(foundryVersion)?.major ?? 14);
    const systemId = String(g?.system?.id || "unknown");
    const systemVersion = String(g?.system?.version || "");
    const hubVersion = String(g?.modules?.get?.(MODULE_ID)?.version || "1.0.1");
    const worldName = String(g?.world?.title || g?.world?.id || "");
    const activeQualityPreset = String(readHubSetting(SETTINGS_KEYS.ACTIVE_QUALITY_PRESET, g) || "balanced");
    const consolidatingControls = Boolean(this._isConsolidatingControls?.());

    return {
      foundryVersion,
      foundryGeneration,
      systemId,
      systemVersion,
      hubVersion,
      worldName,
      activeQualityPreset,
      consolidatingControls
    };
  }

  _resolveModuleApi(moduleId) {
    if (typeof this._getModuleApi === "function") {
      const api = this._getModuleApi(moduleId);
      if (api) return api;
    }
    return this._game()?.modules?.get?.(moduleId)?.api || null;
  }

  /**
   * Synchronously evaluate current ecosystem conflict & integration rules.
   */
  evaluateConflicts(discoveredModules = null, healthResults = null) {
    const g = this._game();
    const modules = Array.isArray(discoveredModules) ? discoveredModules : this._getModules();
    const env = this._getEnvironmentInfo();
    const extraRules = this._getExtraConflictRules?.() || [];
    const effectiveHealthResults = Array.isArray(healthResults)
      ? healthResults
      : this._lastReport?.modules || null;

    return evaluateEcosystemConflicts({
      allModules: g?.modules || modules,
      discoveredModules: modules,
      foundryVersion: env.foundryVersion,
      systemId: env.systemId,
      systemVersion: env.systemVersion,
      consolidatingControls: env.consolidatingControls,
      healthResults: effectiveHealthResults,
      i18n: g?.i18n ?? null,
      extraRules
    });
  }

  async _auditSingleModule(mod, foundryVersion) {
    const i18n = this._game()?.i18n ?? null;
    const compat = evaluateCompatibility(mod.compatibility, foundryVersion, i18n);
    const baseRow = {
      id: mod.id,
      moduleId: mod.id,
      title: mod.title || mod.id,
      shortName: mod.shortName || mod.title || mod.id,
      version: mod.version || "0.0.0",
      active: Boolean(mod.active),
      compatibility: compat,
      compatStatus: compat.label,
      hasMcpHealthCheck: false,
      mcpSupported: false,
      ok: true,
      status: mod.active ? "no-mcp" : "inactive",
      activeTickers: 0,
      webglContexts: 0,
      cacheStats: null,
      damagePipeline: null,
      warnings: [],
      errors: [],
      error: null,
      durationMs: 0,
      raw: null
    };

    if (!mod.active) {
      return baseRow;
    }

    const api = this._resolveModuleApi(mod.id);
    const healthCheckFn = api?.mcp?.healthCheck;

    if (typeof healthCheckFn !== "function") {
      if (!compat.ok && compat.message) {
        baseRow.warnings.push(compat.message);
        baseRow.status = "warning";
      }
      return baseRow;
    }

    baseRow.hasMcpHealthCheck = true;
    baseRow.mcpSupported = true;
    const started = Date.now();

    try {
      const payload = await runCheckWithTimeout(() => healthCheckFn.call(api.mcp), this._timeoutMs);
      baseRow.durationMs = Date.now() - started;
      baseRow.raw = payload && typeof payload === "object" ? payload : null;

      const payloadOk = payload && typeof payload === "object" ? payload.ok !== false : Boolean(payload);
      const activeTickers = Number.isFinite(Number(payload?.activeTickers)) ? Number(payload.activeTickers) : 0;
      const webglContexts = Number.isFinite(Number(payload?.webglContexts)) ? Number(payload.webglContexts) : 0;
      const warnings = Array.isArray(payload?.warnings) ? payload.warnings.map((w) => String(w)) : [];

      if (!compat.ok && compat.message) {
        warnings.push(compat.message);
      }

      baseRow.ok = payloadOk;
      baseRow.version = payload?.version ? String(payload.version) : baseRow.version;
      baseRow.activeTickers = activeTickers;
      baseRow.webglContexts = webglContexts;
      baseRow.cacheStats = payload?.cacheStats ?? null;
      baseRow.damagePipeline =
        payload?.damagePipeline && typeof payload.damagePipeline === "object"
          ? payload.damagePipeline
          : null;
      baseRow.warnings = warnings;
      baseRow.status = !payloadOk ? "error" : warnings.length > 0 ? "warning" : "ok";
      return baseRow;
    } catch (err) {
      baseRow.durationMs = Date.now() - started;
      const errMsg = err instanceof Error ? err.message : String(err);
      baseRow.ok = false;
      baseRow.status = "error";
      baseRow.error = errMsg;
      baseRow.errors = [errMsg];
      return baseRow;
    }
  }

  /**
   * Run parallel health audit across all discovered NYA modules + ecosystem conflict evaluation.
   * Isolates any sibling exception so a failing module never crashes the audit.
   */
  async runAudit(discoveredModules = null) {
    const modules = Array.isArray(discoveredModules) ? discoveredModules : this._getModules();
    const env = this._getEnvironmentInfo();
    const timestamp = new Date().toISOString();

    const settled = await Promise.all(
      modules.map((mod) => this._auditSingleModule(mod, env.foundryVersion))
    );

    const conflictResult = this.evaluateConflicts(modules, settled);
    const conflicts = conflictResult.findings || [];

    let activeCount = 0;
    let mcpSupportedCount = 0;
    let healthyCount = 0;
    let warningCount = 0;
    let errorCount = 0;
    let totalActiveTickers = 0;
    let totalWebglContexts = 0;

    for (const row of settled) {
      if (row.active) activeCount++;
      if (row.hasMcpHealthCheck) mcpSupportedCount++;
      if (row.status === "error" || row.ok === false) errorCount++;
      else if (row.status === "warning" || row.warnings.length > 0) warningCount++;
      else healthyCount++;

      totalActiveTickers += Number(row.activeTickers) || 0;
      totalWebglContexts += Number(row.webglContexts) || 0;
    }

    const report = {
      ok: errorCount === 0 && conflictResult.summary.errors === 0,
      timestamp,
      generatedAt: timestamp,
      environment: env,
      foundryVersion: env.foundryVersion,
      foundryGeneration: env.foundryGeneration,
      systemId: env.systemId,
      systemVersion: env.systemVersion,
      modules: settled,
      conflicts,
      conflictSummary: conflictResult.summary,
      summary: {
        totalDiscovered: settled.length,
        activeCount,
        mcpSupportedCount,
        healthyCount,
        warningCount,
        errorCount,
        totalActiveTickers,
        totalWebglContexts,
        conflictCount: conflicts.length,
        conflictErrors: conflictResult.summary.errors,
        conflictWarnings: conflictResult.summary.warnings
      },
      markdown: ""
    };

    report.markdown = formatDiagnosticsMarkdown(report, { anonymizeWorld: true });
    this._lastReport = report;
    return report;
  }

  getLastReport() {
    return this._lastReport;
  }

  formatAuditMarkdown(report = this._lastReport, options = { anonymizeWorld: true }) {
    if (!report) return "";
    return formatDiagnosticsMarkdown(report, options);
  }
}

export function createHealthAggregator(options) {
  return new HealthAggregator(options);
}
