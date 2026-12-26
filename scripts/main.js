/**
 * NYAHR Module Hub — Main Entry Lifecycle, Public API & UI Controller Adapter
 *
 * Foundry VTT v14 (14.370+) / v13 compatible, system-agnostic, pure DOM only,
 * zero idle animation/ticker/interval overhead when Hub UI is closed.
 */

import {
  CATEGORIES,
  DEFAULT_OFFICIAL_CATALOG_URL,
  HOOK_NAMES,
  HUB_TABS,
  MODULE_ID,
  SETTINGS_KEYS
} from "./constants.js";
import {
  getHubSettingsState,
  normalizeCatalogSources,
  normalizePinnedTools,
  registerHubSettings,
  writeHubSetting
} from "./settings.js";
import { createRegistryService } from "./runtime/registry-service.js";
import { createSettingsBridge } from "./runtime/settings-bridge.js";
import { createHealthAggregator } from "./runtime/health-aggregator.js";
import { createCatalogClient } from "./runtime/catalog-client.js";
import { createControlConsolidator } from "./runtime/control-consolidator.js";
import { getHubAppInstance, openHubApp } from "./ui/hub-app.js";
import {
  closeQuickLauncherPopover,
  toggleQuickLauncherPopover
} from "./ui/quick-launcher-popover.js";
import {
  openProfileExportDialog,
  openProfileImportDialog
} from "./ui/profile-dialog.js";
import { hubLocalize, isChineseLocale } from "./i18n.js";
import {
  createSettingsPanelClass,
  getGroupedSettingsPanelInstance,
  openGroupedSettingsPanel,
  renderGroupedSettingsDOM,
  resetAllSettingsToDefaults,
  resetSettingsGroupToDefaults
} from "./ui/grouped-settings-panel.js";

const SIDEBAR_BUTTON_ATTR = "data-nyahr-hub-launch";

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

/**
 * Pure-DOM helper resolving either a Foundry v14 HTMLElement or a v13/legacy
 * array-like wrapper (`[HTMLElement]`) using native DOM APIs only.
 *
 * @param {any} htmlOrElement
 * @returns {HTMLElement | null}
 */
export function resolveDomElement(htmlOrElement) {
  if (!htmlOrElement) return null;
  if (typeof globalThis.HTMLElement !== "undefined" && htmlOrElement instanceof globalThis.HTMLElement) {
    return htmlOrElement;
  }
  if (typeof htmlOrElement.querySelector === "function") {
    return htmlOrElement;
  }
  if (htmlOrElement[0] && typeof htmlOrElement[0].querySelector === "function") {
    return htmlOrElement[0];
  }
  return null;
}

/**
 * Idempotently inject the pure-DOM NYAHR Hub quick-launch button at the top
 * of the Foundry right sidebar Settings tab (`renderSettings` hook).
 *
 * @param {any} htmlOrElement
 * @param {{ onOpen?: Function, gameRef?: any, doc?: Document }} [options]
 * @returns {HTMLElement | null}
 */
export function injectSettingsSidebarButton(htmlOrElement, options = {}) {
  const root = resolveDomElement(htmlOrElement);
  const doc = options.doc || root?.ownerDocument || globalThis.document;
  if (!root || !doc || typeof doc.createElement !== "function") return null;

  const existing = root.querySelector(`[${SIDEBAR_BUTTON_ATTR}]`);
  if (existing) return existing;

  const gameRef = options.gameRef || globalThis.game;
  const label = localizeLabel(
    gameRef,
    "NYAHR_HUB.Controls.SidebarLaunchButtonWithShortcut",
    hubLocalize(
      "NYAHR_HUB.Controls.SidebarLaunchButton",
      "Open NYAHR Module Hub (Alt+Shift+N)",
      gameRef
    )
  );

  const wrapper = doc.createElement("div");
  wrapper.className = "nyahr-hub-sidebar-launch";
  wrapper.setAttribute(SIDEBAR_BUTTON_ATTR, "true");

  const button = doc.createElement("button");
  button.type = "button";
  button.className = "nyahr-hub-sidebar-btn";
  button.setAttribute("data-action", "open-nyahr-hub");
  button.title = label;

  const icon = doc.createElement("i");
  icon.className = "fa-solid fa-cubes-stacked";
  icon.setAttribute("aria-hidden", "true");

  const span = doc.createElement("span");
  span.textContent = label;

  button.appendChild(icon);
  button.appendChild(span);
  button.addEventListener("click", (event) => {
    event?.preventDefault?.();
    options.onOpen?.("deck");
  });

  wrapper.appendChild(button);

  const insertTarget =
    root.querySelector(".settings-sidebar, #settings-game, section.settings, .directory-list") || root;

  if (typeof insertTarget.prepend === "function") {
    insertTarget.prepend(wrapper);
  } else if (typeof insertTarget.insertBefore === "function") {
    insertTarget.insertBefore(wrapper, insertTarget.firstChild || null);
  } else if (typeof insertTarget.appendChild === "function") {
    insertTarget.appendChild(wrapper);
  }

  return wrapper;
}

function registerOpenHubKeybinding(gameRef, onTrigger) {
  if (!gameRef?.keybindings?.register) return false;
  const keyboardManager =
    globalThis.foundry?.helpers?.interaction?.KeyboardManager ?? globalThis.KeyboardManager;
  const altKey = keyboardManager?.MODIFIER_KEYS?.ALT ?? "Alt";
  const shiftKey = keyboardManager?.MODIFIER_KEYS?.SHIFT ?? "Shift";

  gameRef.keybindings.register(MODULE_ID, "openHub", {
    name: "NYAHR_HUB.Keybindings.OpenHub.Name",
    hint: "NYAHR_HUB.Keybindings.OpenHub.Hint",
    editable: [
      {
        key: "KeyN",
        modifiers: [altKey, shiftKey]
      }
    ],
    onDown: () => {
      onTrigger?.();
      return true;
    },
    precedence: globalThis.CONST?.KEYBINDING_PRECEDENCE?.NORMAL ?? 0
  });

  return true;
}

/**
 * Create a self-contained NYAHR Hub runtime instance.
 * Supports dependency injection for deterministic unit testing in Node.js as well as
 * live execution inside Foundry VTT v14/v13.
 */
export function createHubRuntime(env = {}) {
  const getGame = () => env.gameRef || globalThis.game;
  const getHooks = () => env.hooksRef || globalThis.Hooks;
  const getUi = () => env.uiRef || globalThis.ui;

  let initialized = false;
  let ready = false;
  let settingsSidebarHookFn = null;
  let publicApi = null;
  let controller = null;
  let consolidateSettingChangeSeq = 0;

  const rerenderOpenHub = () => {
    const app = getHubAppInstance();
    if (app?.rendered && typeof app.render === "function") {
      try {
        app.render({ force: false });
      } catch {
        app.render(false);
      }
    }
  };

  const registry = createRegistryService({
    gameRef: env.gameRef || null,
    hooksRef: env.hooksRef || null,
    getCustomManagedIds: () => getHubSettingsState(getGame()).customManagedModuleIds,
    setCustomManagedIds: (ids) => writeHubSetting(SETTINGS_KEYS.CUSTOM_MANAGED_IDS, ids, getGame())
  });

  const settingsBridge = createSettingsBridge({
    gameRef: env.gameRef || null,
    hooksRef: env.hooksRef || null,
    getModules: () => registry.getModules()
  });

  const controlConsolidator = createControlConsolidator({
    gameRef: env.gameRef || null,
    hooksRef: env.hooksRef || null,
    uiRef: env.uiRef || null,
    isConsolidateEnabled: () => getHubSettingsState(getGame()).consolidateSceneControls,
    getDeclaredToolNames: () => registry.getDeclaredSceneControlToolNames(),
    onOpenHub: (tab = "deck") => openHub(tab),
    onToggleToolbox: (anchorEl) => toggleToolbox(anchorEl)
  });

  const healthAggregator = createHealthAggregator({
    gameRef: env.gameRef || null,
    getModules: () => registry.getModules(),
    getModuleApi: (id) => registry.getModuleApi(id),
    getExtraConflictRules: () => registry.getDeclaredConflictRules(),
    isConsolidatingControls: () => getHubSettingsState(getGame()).consolidateSceneControls
  });

  const catalogClient = createCatalogClient({
    fetchImpl: env.fetchImpl || null,
    storage: env.storage,
    getSources: () => getHubSettingsState(getGame()).catalogSources,
    getInstalledModules: () => registry.getModules()
  });

  registry.subscribe((modules) => {
    catalogClient.recomputeComparison(modules);
    rerenderOpenHub();
  });

  function notify(level, message) {
    const notifications = getUi()?.notifications;
    const fn = notifications?.[level] || notifications?.info;
    if (typeof fn === "function") {
      fn.call(notifications, String(message || ""));
    }
  }

  function openHub(tab) {
    const state = getHubSettingsState(getGame());
    const targetTab = HUB_TABS.includes(tab) ? tab : state.lastActiveTab || "deck";
    if (HUB_TABS.includes(tab)) {
      writeHubSetting(SETTINGS_KEYS.LAST_TAB, targetTab, getGame());
    }
    if (typeof env.openHubAppImpl === "function") {
      return env.openHubAppImpl(controller, targetTab);
    }
    return openHubApp(controller, targetTab);
  }

  function toggleToolbox(anchorEl = null) {
    if (typeof env.toggleToolboxImpl === "function") {
      return env.toggleToolboxImpl(controller, anchorEl);
    }
    return toggleQuickLauncherPopover(controller, anchorEl);
  }

  function buildToolboxToolList() {
    const sweptTools = controlConsolidator.getToolboxTools();
    const discovered = registry.getModules();
    const toolToMod = new Map();

    for (const mod of discovered) {
      for (const toolName of mod.sceneControlToolNames || []) {
        toolToMod.set(toolName, mod);
      }
    }

    const enriched = sweptTools.map((tool) => {
      const matchedMod =
        toolToMod.get(tool.id) ||
        toolToMod.get(tool.name) ||
        discovered.find((m) => tool.id.startsWith(`${m.id}-`) || tool.name.startsWith(`${m.id}-`)) ||
        null;

      return {
        ...tool,
        moduleId: matchedMod?.id || "",
        moduleShortName: matchedMod?.shortName || tool.group,
        accent: matchedMod?.accent || "#38bdf8"
      };
    });

    if (enriched.length > 0) {
      return enriched;
    }

    // Fallback: expose active discovered module quick actions if SceneControls haven't fired yet
    const isGM = getGame()?.user ? Boolean(getGame().user.isGM) : true;
    const fallbackTools = [];
    for (const mod of discovered) {
      if (!mod.active) continue;
      for (const action of mod.actions || []) {
        if (action.gmOnly && !isGM) continue;
        const actionTitle = action.labelKey
          ? hubLocalize(action.labelKey, action.enLabel || action.label || action.id, getGame()?.i18n)
          : !isChineseLocale(getGame()?.i18n) && action.enLabel
            ? action.enLabel
            : action.label || action.enLabel || action.id;
        const modShort = mod.shortNameKey
          ? hubLocalize(mod.shortNameKey, mod.enShortName || mod.shortName || mod.title || mod.id, getGame()?.i18n)
          : !isChineseLocale(getGame()?.i18n) && mod.enShortName
            ? mod.enShortName
            : mod.shortName || mod.title || mod.id;
        fallbackTools.push({
          id: `${mod.id}:${action.id}`,
          name: action.id,
          title: actionTitle,
          icon: action.icon || mod.icon || "fa-solid fa-cube",
          moduleId: mod.id,
          moduleShortName: modShort,
          group: modShort || mod.category || hubLocalize("NYAHR_HUB.Toolbox.DefaultModuleGroup", "NYAHR Tools", getGame()?.i18n),
          accent: mod.accent || "#38bdf8",
          active: false,
          toggle: false,
          actionId: action.id
        });
      }
    }
    return fallbackTools;
  }

  function buildHealthCheckPayload() {
    const g = getGame();
    const hubMod = g?.modules?.get?.(MODULE_ID);
    const settingsState = getHubSettingsState(g);
    const registryStats = registry.getStats();
    const consolidatorStats = controlConsolidator.getStats();
    const catalogCache = catalogClient.getCacheStats();
    const warnings = [];

    if (catalogCache.offline && catalogCache.errorCount > 0) {
      warnings.push("Catalog remote feed unreachable; running in offline/cached fallback mode.");
    }

    return {
      ok: true,
      moduleId: MODULE_ID,
      version: String(hubMod?.version || "1.0.1"),
      activeTickers: 0,
      webglContexts: 0,
      cacheStats: {
        ...catalogCache,
        registryModules: registryStats.total,
        sweptSceneControls: consolidatorStats.sweptCount
      },
      discoveredCount: registryStats.total,
      consolidatingControls: settingsState.consolidateSceneControls,
      warnings
    };
  }

  controller = {
    openHub: (tab = "deck") => openHub(tab),
    getModules: () => registry.getModules(),
    getCategories: () => [...CATEGORIES],
    getConflicts: () => healthAggregator.evaluateConflicts().findings,
    getCatalogState: () => catalogClient.getState(),
    refreshCatalog: (opts = {}) => catalogClient.refresh(opts),
    addCustomModule: (id) => registry.addCustomManagedModule(id),
    removeCustomModule: (id) => registry.removeCustomManagedModule(id),
    invokeModuleAction: (moduleId, actionId) => registry.invokeAction(moduleId, actionId),
    listModuleSettings: (moduleId) => settingsBridge.getModuleSettingItems(moduleId),
    searchSettings: (query) => settingsBridge.searchSettings(query),
    setSettingValue: (moduleId, key, value) => settingsBridge.setSettingValue(moduleId, key, value),
    openSettingMenu: (moduleId, menuKey) => settingsBridge.openSettingMenu(moduleId, menuKey),
    applyQualityPreset: (presetId) => settingsBridge.applyQualityPreset(presetId),
    getActiveQualityPreset: () => getHubSettingsState(getGame()).activeQualityPreset,
    exportProfile: (opts = {}) => settingsBridge.exportEcosystemProfile(null, opts),
    previewImportProfile: (json) => settingsBridge.importEcosystemProfile(json, null, { dryRun: true }),
    importProfile: (json, opts = {}) => settingsBridge.importEcosystemProfile(json, null, opts),
    runHealthAudit: () => healthAggregator.runAudit(),
    getLastHealthAudit: () => healthAggregator.getLastReport(),
    formatAuditMarkdown: (report) => healthAggregator.formatAuditMarkdown(report),
    isConsolidatingControls: () => getHubSettingsState(getGame()).consolidateSceneControls,
    setConsolidatingControls: async (enabled) => {
      const next = Boolean(enabled);
      const seqBefore = consolidateSettingChangeSeq;
      const res = await writeHubSetting(SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS, next, getGame());
      if (res.ok && consolidateSettingChangeSeq === seqBefore) {
        if (!next) {
          closeQuickLauncherPopover();
        }
        controlConsolidator.refresh();
      }
      return res;
    },
    getPinnedTools: () => getHubSettingsState(getGame()).pinnedToolboxTools,
    setPinnedTools: (tools) =>
      writeHubSetting(SETTINGS_KEYS.PINNED_TOOLS, normalizePinnedTools(tools), getGame()),
    getCatalogSources: () => getHubSettingsState(getGame()).catalogSources,
    setCatalogSources: (sources) =>
      writeHubSetting(SETTINGS_KEYS.CATALOG_SOURCES, normalizeCatalogSources(sources), getGame()),
    getToolboxTools: () => buildToolboxToolList(),
    invokeToolboxTool: async (toolId, event = null) => {
      const swept = controlConsolidator.invokeToolboxTool(toolId, event);
      if (swept.ok) return swept;
      // Fallback for moduleId:actionId entries
      const sep = String(toolId || "").indexOf(":");
      if (sep > 0) {
        const modId = toolId.slice(0, sep);
        const actionId = toolId.slice(sep + 1);
        return await registry.invokeAction(modId, actionId);
      }
      return swept;
    },
    isGM: () => {
      const g = getGame();
      return g?.user ? Boolean(g.user.isGM) : true;
    },
    notify,
    openProfileDialog: (mode = "export") => {
      if (mode === "import") {
        return openProfileImportDialog(controller, () => rerenderOpenHub());
      }
      return openProfileExportDialog(controller);
    }
  };

  publicApi = Object.freeze({
    moduleId: MODULE_ID,
    get version() {
      return String(getGame()?.modules?.get?.(MODULE_ID)?.version || "1.0.1");
    },
    open: (tab = "deck") => openHub(tab),
    registerModule: (descriptor) => registry.registerModule(descriptor),
    unregisterModule: (moduleId) => registry.unregisterModule(moduleId),
    getDiscoveredModules: () => registry.getModules(),
    runHealthAudit: () => healthAggregator.runAudit(),
    applyQualityPreset: (presetId) => settingsBridge.applyQualityPreset(presetId),
    exportEcosystemProfile: (options = {}) => settingsBridge.exportEcosystemProfile(null, options),
    importEcosystemProfile: (json, { dryRun = false, ...rest } = {}) =>
      settingsBridge.importEcosystemProfile(json, null, { dryRun, ...rest }),
    refreshCatalog: (options = {}) => catalogClient.refresh(options),
    toggleToolbox: (anchorEl = null) => toggleToolbox(anchorEl),
    createSettingsPanelClass: (spec) => createSettingsPanelClass(spec),
    openGroupedSettingsPanel: (spec, options = {}) => openGroupedSettingsPanel(spec, options),
    getGroupedSettingsPanelInstance: (panelId) => getGroupedSettingsPanelInstance(panelId),
    renderGroupedSettingsDOM: (containerEl, spec, options = {}) =>
      renderGroupedSettingsDOM(containerEl, spec, options),
    resetSettingsGroupToDefaults: (spec, groupId, options = {}) =>
      resetSettingsGroupToDefaults(spec, groupId, options),
    resetAllSettingsToDefaults: (spec, options = {}) =>
      resetAllSettingsToDefaults(spec, options),
    getController: () => controller,
    mcp: Object.freeze({
      healthCheck: buildHealthCheckPayload
    })
  });

  function init() {
    if (initialized) return publicApi;
    initialized = true;

    const g = getGame();
    const H = getHooks();

    registerHubSettings(({ key }) => {
      if (key === SETTINGS_KEYS.CONSOLIDATE_SCENE_CONTROLS) {
        consolidateSettingChangeSeq++;
        if (!getHubSettingsState(g).consolidateSceneControls) {
          closeQuickLauncherPopover();
        }
        controlConsolidator.refresh();
      } else if (key === SETTINGS_KEYS.CUSTOM_MANAGED_IDS) {
        registry.refresh();
      }
      rerenderOpenHub();
    }, g);

    registerOpenHubKeybinding(g, () => openHub());

    if (H?.on) {
      settingsSidebarHookFn = (_app, htmlOrEl) => {
        injectSettingsSidebarButton(htmlOrEl, {
          onOpen: (tab) => openHub(tab),
          gameRef: g
        });
      };
      H.on("renderSettings", settingsSidebarHookFn);
    }

    controlConsolidator.install();
    return publicApi;
  }

  function onReady() {
    if (ready) return publicApi;
    ready = true;

    const g = getGame();
    const H = getHooks();

    // Expose public API on both globalThis.nyahrHub and game.modules.get("nyahr-hub").api
    if (env.exposeGlobal !== false) {
      globalThis.nyahrHub = publicApi;
    }
    const selfMod = g?.modules?.get?.(MODULE_ID);
    if (selfMod) {
      selfMod.api = publicApi;
    }

    // Initial discovery before inviting Tier 1 hook registrations
    registry.refresh();

    // Allow sibling & future NYA modules to register via Hooks.once("nyahrHub.register", hub => ...)
    try {
      H?.callAll?.(HOOK_NAMES.REGISTER, publicApi);
    } catch (err) {
      console.warn(`[${MODULE_ID}] Error while dispatching ${HOOK_NAMES.REGISTER} hook`, err);
    }

    // Re-sync registry & hydrate local catalog cache synchronously (zero blocking)
    registry.refresh();
    catalogClient.loadFromCache(registry.getModules());

    // Refresh scene controls only when Hub owns consolidation or its native button missed initial render
    const scheduleControlRefresh = () => {
      const controlsApp = getUi()?.controls;
      if (!controlsApp?.rendered) return;
      const hubState = getHubSettingsState(g);
      if (hubState.consolidateSceneControls) {
        controlConsolidator.refresh();
        return;
      }
      const tacticalUi = g?.modules?.get?.("nyahr-tactical-ui");
      const tacticalUiState =
        typeof tacticalUi?.api?.getState === "function" ? tacticalUi.api.getState() : null;
      const tacticalUiConsolidating = Boolean(
        tacticalUi?.active && tacticalUiState?.enabled && tacticalUiState?.consolidateControls
      );
      if (tacticalUiConsolidating) return;
      if (!controlConsolidator.hasHubToolRegistered(controlsApp)) {
        controlConsolidator.refresh();
      }
    };
    if (typeof globalThis.queueMicrotask === "function") {
      globalThis.queueMicrotask(scheduleControlRefresh);
    } else {
      scheduleControlRefresh();
    }

    // Optional non-blocking async catalog update check (never blocks startup or throws;
    // skips unhosted builtin placeholder URL so existing worlds stay quiet in local mode)
    const state = getHubSettingsState(g);
    const hasActiveRemoteCatalogSource = state.catalogSources.some(
      (s) => s.enabled && !(s.builtin && s.url === DEFAULT_OFFICIAL_CATALOG_URL)
    );
    if (state.autoCheckUpdates && hasActiveRemoteCatalogSource && env.autoRefreshCatalog !== false) {
      Promise.resolve()
        .then(() => catalogClient.refresh())
        .catch(() => {
          /* offline degradation handled inside catalogClient */
        });
    }

    return publicApi;
  }

  function teardown() {
    const H = getHooks();
    if (settingsSidebarHookFn && H?.off) {
      H.off("renderSettings", settingsSidebarHookFn);
      settingsSidebarHookFn = null;
    }
    controlConsolidator.uninstall();
    closeQuickLauncherPopover();
  }

  return {
    init,
    onReady,
    teardown,
    api: publicApi,
    controller,
    services: {
      registry,
      settingsBridge,
      healthAggregator,
      catalogClient,
      controlConsolidator
    }
  };
}

let defaultRuntime = null;

export function getDefaultHubRuntime() {
  return defaultRuntime;
}

if (typeof globalThis.Hooks?.once === "function") {
  defaultRuntime = createHubRuntime();
  globalThis.Hooks.once("init", () => {
    defaultRuntime.init();
  });
  globalThis.Hooks.once("ready", () => {
    defaultRuntime.onReady();
  });
}
