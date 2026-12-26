/**
 * Pure ESM Engine Barrel for NYAHR Ecosystem Module Hub (nyahr-hub).
 * Zero Foundry or DOM dependencies.
 */

export {
  isEcosystemCandidate,
  inferCategory,
  sniffApiActions,
  inferQualitySettings,
  discoverEcosystemModules
} from "./discovery-engine.js";

export {
  parseSemver,
  compareSemver,
  isUpdateAvailable,
  normalizeCatalogPayload,
  mergeCatalogSources,
  buildCatalogComparison
} from "./semver-catalog.js";

export {
  PROFILE_SCHEMA_VERSION,
  isSensitiveSettingKey,
  encodeEcosystemProfile,
  parseEcosystemProfile,
  diffEcosystemProfile,
  computeQualityPresetPlan
} from "./profile-codec.js";

export {
  DAMAGE_PIPELINE_SPECS,
  BUILTIN_CONFLICT_RULES,
  evaluateEcosystemConflicts,
  formatDiagnosticsMarkdown
} from "./conflict-rules.js";
