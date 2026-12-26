/**
 * Shared constants for NYAHR Ecosystem Module Hub (nyahr-hub).
 * Pure ESM with zero Foundry or DOM dependencies.
 */

export const MODULE_ID = "nyahr-hub";
export const MODULE_TITLE = "NYAHR Module Hub";
export const FLAG_SCOPE = "nyahr-hub";
export const MANIFEST_FLAG_KEY = "nyahrHub";
export const HUB_APP_CLASS = "nyahr-hub-app";
export const HUB_TOOL_NAME = "nyahr-hub-open";
export const TOOLBOX_CONTROL_NAME = "nyahr-hub-toolbox";

export const SETTINGS_KEYS = Object.freeze({
  CONSOLIDATE_SCENE_CONTROLS: "consolidateSceneControls",
  PINNED_TOOLS: "pinnedToolboxTools",
  CATALOG_SOURCES: "catalogSources",
  CUSTOM_MANAGED_IDS: "customManagedModuleIds",
  ACTIVE_QUALITY_PRESET: "activeQualityPreset",
  RECOMMENDED_QUALITY_PRESET: "recommendedQualityPreset",
  AUTO_CHECK_UPDATES: "autoCheckUpdates",
  LAST_TAB: "lastActiveTab"
});

export const CATEGORIES = Object.freeze([
  Object.freeze({
    id: "combat-ai",
    label: "Combat & AI",
    enLabel: "Combat & AI",
    labelKey: "NYAHR_HUB.Categories.CombatAi",
    icon: "fa-solid fa-crosshairs",
    accent: "#ef4444",
    order: 10
  }),
  Object.freeze({
    id: "terrain-map",
    label: "Terrain & Map",
    enLabel: "Terrain & Map",
    labelKey: "NYAHR_HUB.Categories.TerrainMap",
    icon: "fa-solid fa-map-location-dot",
    accent: "#22c55e",
    order: 20
  }),
  Object.freeze({
    id: "gear-economy",
    label: "Gear & Economy",
    enLabel: "Gear & Economy",
    labelKey: "NYAHR_HUB.Categories.GearEconomy",
    icon: "fa-solid fa-boxes-stacked",
    accent: "#f59e0b",
    order: 30
  }),
  Object.freeze({
    id: "ui-hud",
    label: "UI & Visuals",
    enLabel: "UI & Visuals",
    labelKey: "NYAHR_HUB.Categories.UiHud",
    icon: "fa-solid fa-layer-group",
    accent: "#38bdf8",
    order: 40
  }),
  Object.freeze({
    id: "vehicles-survival",
    label: "Vehicles & Survival",
    enLabel: "Vehicles & Survival",
    labelKey: "NYAHR_HUB.Categories.VehiclesSurvival",
    icon: "fa-solid fa-truck-monster",
    accent: "#a855f7",
    order: 50
  }),
  Object.freeze({
    id: "tools-perf",
    label: "Tools & Performance",
    enLabel: "Tools & Performance",
    labelKey: "NYAHR_HUB.Categories.ToolsPerf",
    icon: "fa-solid fa-wrench",
    accent: "#94a3b8",
    order: 60
  })
]);

export const CATEGORY_MAP = Object.freeze(
  Object.fromEntries(CATEGORIES.map((category) => [category.id, category]))
);

export const DEFAULT_CATEGORY_ID = "tools-perf";

/**
 * Known legacy and companion family module IDs that predate the nyahr-* prefix.
 * Future NYA modules do not need to be added here; they are auto-discovered via
 * nyahr-* prefix, title pattern, author metadata, flags.nyahrHub, or registerModule.
 */
export const KNOWN_FAMILY_IDS = new Set([
  "cluster-initiative"
]);

export const QUALITY_PRESETS = Object.freeze({
  eco: Object.freeze({
    id: "eco",
    level: "low",
    label: "Eco / Static",
    enLabel: "Eco / Static",
    labelKey: "NYAHR_HUB.QualityPresets.Eco",
    description: "Disable non-essential VFX, particles, and heavy rendering to keep low-spec clients smooth.",
    descriptionKey: "NYAHR_HUB.QualityPresets.EcoDesc",
    icon: "fa-solid fa-leaf",
    accent: "#22c55e"
  }),
  balanced: Object.freeze({
    id: "balanced",
    level: "balanced",
    label: "Balanced",
    enLabel: "Balanced",
    labelKey: "NYAHR_HUB.QualityPresets.Balanced",
    description: "Keep core tactical visual indicators and lightweight motion while balancing frame rate.",
    descriptionKey: "NYAHR_HUB.QualityPresets.BalancedDesc",
    icon: "fa-solid fa-gauge-high",
    accent: "#38bdf8"
  }),
  ultra: Object.freeze({
    id: "ultra",
    level: "high",
    label: "Ultra",
    enLabel: "Ultra",
    labelKey: "NYAHR_HUB.QualityPresets.Ultra",
    description: "Enable all full visual effects, lighting animations, and rich feedback for high-spec clients.",
    descriptionKey: "NYAHR_HUB.QualityPresets.UltraDesc",
    icon: "fa-solid fa-bolt",
    accent: "#f59e0b"
  })
});

export const STANDARD_ACTION_METHODS = Object.freeze([
  Object.freeze({
    method: "open",
    label: "Open Main Window",
    enLabel: "Open Main Window",
    labelKey: "NYAHR_HUB.StandardActions.Open",
    icon: "fa-solid fa-window-maximize",
    gmOnly: false
  }),
  Object.freeze({
    method: "openManager",
    label: "Open Manager",
    enLabel: "Open Manager",
    labelKey: "NYAHR_HUB.StandardActions.OpenManager",
    icon: "fa-solid fa-sliders",
    gmOnly: true
  }),
  Object.freeze({
    method: "openPalette",
    label: "Open Palette",
    enLabel: "Open Palette",
    labelKey: "NYAHR_HUB.StandardActions.OpenPalette",
    icon: "fa-solid fa-palette",
    gmOnly: true
  }),
  Object.freeze({
    method: "openGmManager",
    label: "Open GM Manager",
    enLabel: "Open GM Manager",
    labelKey: "NYAHR_HUB.StandardActions.OpenGmManager",
    icon: "fa-solid fa-shield-halved",
    gmOnly: true
  }),
  Object.freeze({
    method: "openGmConfig",
    label: "Open GM Config",
    enLabel: "Open GM Config",
    labelKey: "NYAHR_HUB.StandardActions.OpenGmConfig",
    icon: "fa-solid fa-gear",
    gmOnly: true
  }),
  Object.freeze({
    method: "openArmory",
    label: "Open Armory",
    enLabel: "Open Armory",
    labelKey: "NYAHR_HUB.StandardActions.OpenArmory",
    icon: "fa-solid fa-vest",
    gmOnly: false
  }),
  Object.freeze({
    method: "openSandtable",
    label: "Open 3D Sandtable",
    enLabel: "Open 3D Sandtable",
    labelKey: "NYAHR_HUB.StandardActions.OpenSandtable",
    icon: "fa-solid fa-cube",
    gmOnly: false
  }),
  Object.freeze({
    method: "toggleMinimap",
    label: "Toggle Minimap",
    enLabel: "Toggle Minimap",
    labelKey: "NYAHR_HUB.StandardActions.ToggleMinimap",
    icon: "fa-solid fa-map",
    gmOnly: false
  }),
  Object.freeze({
    method: "openConfig",
    label: "Open Config",
    enLabel: "Open Config",
    labelKey: "NYAHR_HUB.StandardActions.OpenConfig",
    icon: "fa-solid fa-wrench",
    gmOnly: true
  }),
  Object.freeze({
    method: "openCallInTerminal",
    label: "Open Call-In Terminal",
    enLabel: "Open Call-In Terminal",
    labelKey: "NYAHR_HUB.StandardActions.OpenCallInTerminal",
    icon: "fa-solid fa-satellite-dish",
    gmOnly: false
  }),
  Object.freeze({
    method: "openWorkbench",
    label: "Open Workbench",
    enLabel: "Open Workbench",
    labelKey: "NYAHR_HUB.StandardActions.OpenWorkbench",
    icon: "fa-solid fa-screwdriver-wrench",
    gmOnly: false
  }),
  Object.freeze({
    method: "openMarket",
    label: "Open Market",
    enLabel: "Open Market",
    labelKey: "NYAHR_HUB.StandardActions.OpenMarket",
    icon: "fa-solid fa-store",
    gmOnly: false
  }),
  Object.freeze({
    method: "openInventory",
    label: "Open Inventory",
    enLabel: "Open Inventory",
    labelKey: "NYAHR_HUB.StandardActions.OpenInventory",
    icon: "fa-solid fa-briefcase",
    gmOnly: false
  }),
  Object.freeze({
    method: "openDirector",
    label: "Open Director",
    enLabel: "Open Director",
    labelKey: "NYAHR_HUB.StandardActions.OpenDirector",
    icon: "fa-solid fa-film",
    gmOnly: true
  }),
  Object.freeze({
    method: "openEditor",
    label: "Open Editor",
    enLabel: "Open Editor",
    labelKey: "NYAHR_HUB.StandardActions.OpenEditor",
    icon: "fa-solid fa-pen-to-square",
    gmOnly: true
  }),
  Object.freeze({
    method: "openNotes",
    label: "Open Research Notes",
    enLabel: "Open Research Notes",
    labelKey: "NYAHR_HUB.StandardActions.OpenNotes",
    icon: "fa-solid fa-book",
    gmOnly: false
  }),
  Object.freeze({
    method: "openProfiler",
    label: "Open Profiler",
    enLabel: "Open Profiler",
    labelKey: "NYAHR_HUB.StandardActions.OpenProfiler",
    icon: "fa-solid fa-chart-line",
    gmOnly: true
  }),
  Object.freeze({
    method: "refreshTheme",
    label: "Refresh Theme",
    enLabel: "Refresh Theme",
    labelKey: "NYAHR_HUB.StandardActions.RefreshTheme",
    icon: "fa-solid fa-brush",
    gmOnly: false
  })
]);

export const DEFAULT_OFFICIAL_CATALOG_URL =
  "https://raw.githubusercontent.com/nyahr-foundry/nyahr-hub/main/catalog.json";

export const DEFAULT_CATALOG_SOURCES = Object.freeze([
  Object.freeze({
    id: "nyahr-official",
    name: "NYAHR Official Ecosystem Catalog",
    url: DEFAULT_OFFICIAL_CATALOG_URL,
    enabled: false,
    priority: 10,
    builtin: true
  })
]);

export const HOOK_NAMES = Object.freeze({
  REGISTER: "nyahrHub.register",
  UPDATED: "nyahrHub.registryUpdated",
  PRESET_APPLIED: "nyahrHub.qualityPresetApplied"
});

export const HUB_TABS = Object.freeze(["deck", "settings", "health", "catalog"]);
