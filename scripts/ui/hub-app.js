/**
 * NYAHR Module Hub — Main Four-Tab Command Deck (Foundry v14 ApplicationV2 + Pure DOM)
 *
 * Exports:
 *   - NyahrHubApp: Foundry v14 ApplicationV2 window (with Node-safe fallback base class)
 *   - openHubApp(controller, tab): Singleton launcher / tab switcher
 *   - getHubAppInstance(): Access active singleton instance
 *   - renderHubDOM(containerEl, controller, state): Reusable pure-DOM renderer shared
 *     by Foundry ApplicationV2 and offline preview-workbench.html
 */

import { CATEGORIES, HUB_APP_CLASS } from "../constants.js";
import { getHubLocaleTag, hubFormat, hubLocalize, isChineseLocale } from "../i18n.js";
import { openProfileExportDialog, openProfileImportDialog } from "./profile-dialog.js";
import { toggleQuickLauncherPopover } from "./quick-launcher-popover.js";

class FallbackApplicationV2 {
  constructor(options = {}) {
    this.options = options;
    this.rendered = false;
    this.element = null;
  }

  render() {
    this.rendered = true;
    return this;
  }

  async close() {
    this.rendered = false;
    this.element = null;
    return this;
  }

  bringToFront() {}
}

const BaseApplicationV2 =
  globalThis.foundry?.applications?.api?.ApplicationV2 ?? FallbackApplicationV2;

let activeHubApp = null;

const VALID_TABS = new Set(["deck", "settings", "health", "catalog"]);

const SVG_ICONS = {
  cubes: `<svg viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
  heartPulse: `<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  radar: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 12 18 6"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></svg>`,
  search: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  close: `<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  trash: `<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
  copy: `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  download: `<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  upload: `<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  external: `<svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  toolbox: `<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="2" y1="12" x2="22" y2="12"/></svg>`,
  alert: `<svg viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  checkCircle: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/></svg>`,
  shield: `<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  crosshairs: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>`,
  map: `<svg viewBox="0 0 24 24"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  package: `<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
  layout: `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>`,
  truck: `<svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  wrench: `<svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  leaf: `<svg viewBox="0 0 24 24"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`,
  scale: `<svg viewBox="0 0 24 24"><line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M6 7l-3 7h6l-3-7z"/><path d="M18 7l-3 7h6l-3-7z"/><line x1="8" y1="21" x2="16" y2="21"/></svg>`,
  star: `<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  book: `<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  code: `<svg viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  globe: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function svgIcon(name) {
  const svg = SVG_ICONS[name] ?? SVG_ICONS.cubes;
  return `<span class="nhub-icon" aria-hidden="true">${svg}</span>`;
}

function renderDynamicIcon(faClass, fallbackKey = "cubes") {
  const cls = String(faClass || "").trim();
  if (!cls) return svgIcon(fallbackKey);
  if (cls.includes("cubes") || cls.includes("layer")) return svgIcon("cubes");
  if (cls.includes("crosshairs") || cls.includes("robot") || cls.includes("jet") || cls.includes("bullseye") || cls.includes("gun")) {
    return svgIcon("crosshairs");
  }
  if (cls.includes("map") || cls.includes("fort") || cls.includes("mountain") || cls.includes("wall") || cls.includes("compass")) {
    return svgIcon("map");
  }
  if (cls.includes("shield") || cls.includes("vest")) return svgIcon("shield");
  if (cls.includes("coins") || cls.includes("store") || cls.includes("box") || cls.includes("briefcase") || cls.includes("warehouse")) {
    return svgIcon("package");
  }
  if (cls.includes("display") || cls.includes("window") || cls.includes("hud") || cls.includes("circle-dot") || cls.includes("camera")) {
    return svgIcon("layout");
  }
  if (cls.includes("truck") || cls.includes("car") || cls.includes("horse") || cls.includes("tank") || cls.includes("helmet")) {
    return svgIcon("truck");
  }
  if (cls.includes("wrench") || cls.includes("gear") || cls.includes("cog") || cls.includes("gauge") || cls.includes("screwdriver")) {
    return svgIcon("wrench");
  }
  if (cls.includes("wand") || cls.includes("sparkles") || cls.includes("star") || cls.includes("fire")) {
    return svgIcon("star");
  }
  if (cls.includes("book") || cls.includes("scroll")) return svgIcon("book");
  if (cls.includes("bolt") || cls.includes("light")) return svgIcon("bolt");
  return `<i class="${escapeHtml(cls)} nhub-fa-icon" aria-hidden="true"></i>`;
}

async function copyToClipboard(text) {
  if (globalThis.navigator?.clipboard?.writeText) {
    try {
      await globalThis.navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function getCategoryList(controller) {
  const fromCtrl = typeof controller?.getCategories === "function" ? controller.getCategories() : null;
  const raw = Array.isArray(fromCtrl) && fromCtrl.length > 0
    ? fromCtrl
    : Array.isArray(CATEGORIES)
      ? CATEGORIES
      : Object.values(CATEGORIES ?? {});
  return [...raw].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

function resolveCategoryLabel(cat) {
  if (!cat || typeof cat !== "object") return "";
  if (cat.labelKey) return hubLocalize(cat.labelKey, cat.enLabel || cat.label || cat.id || "");
  return !isChineseLocale() && cat.enLabel ? cat.enLabel : (cat.label || cat.enLabel || cat.id || "");
}

function resolveModuleShortName(mod) {
  if (!mod || typeof mod !== "object") return "";
  if (mod.shortNameKey) {
    return hubLocalize(mod.shortNameKey, mod.enShortName || mod.shortName || mod.title || mod.id || "");
  }
  if (!isChineseLocale() && mod.enShortName) {
    return mod.enShortName;
  }
  return mod.shortName || mod.title || mod.id || "";
}

function resolveActionLabel(act) {
  if (!act || typeof act !== "object") return "";
  if (act.labelKey) return hubLocalize(act.labelKey, act.enLabel || act.label || act.id || "");
  if (!isChineseLocale() && act.enLabel) return act.enLabel;
  return act.label || act.enLabel || act.id || "";
}

function normalizeTier(mod) {
  const source = String(mod.discoverySource ?? mod.source ?? "").toLowerCase();
  if (source === "explicit" || source === "runtime") {
    return { key: "explicit", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Explicit", "Explicit"), cls: "nhub-badge--accent" };
  }
  if (source === "manifest" || source === "flags") {
    return { key: "manifest", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Manifest", "Manifest"), cls: "nhub-badge--ok" };
  }
  if (source === "custom" || mod.isCustomManaged || mod.isCustom || mod.custom) {
    return { key: "custom", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Custom", "Custom"), cls: "nhub-badge--violet" };
  }
  const tierRaw = String(mod.discoveryTier ?? mod.tier ?? "").toLowerCase();
  if (tierRaw === "1" || tierRaw === "explicit") {
    return { key: "explicit", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Explicit", "Explicit"), cls: "nhub-badge--accent" };
  }
  if (tierRaw === "2" || tierRaw === "manifest") {
    return { key: "manifest", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Manifest", "Manifest"), cls: "nhub-badge--ok" };
  }
  return { key: "heuristic", label: hubLocalize("NYAHR_HUB.DiscoveryTier.Heuristic", "Heuristic"), cls: "nhub-badge--muted" };
}

function normalizeModuleSettingsList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    const settings = Array.isArray(raw.settings) ? raw.settings : [];
    const menus = Array.isArray(raw.menus)
      ? raw.menus.map((m) => ({
          ...m,
          isMenu: true,
          type: "menu",
          menuKey: m.menuKey ?? m.key,
          buttonLabel: m.label ?? m.name ?? hubLocalize("NYAHR_HUB.SettingsTab.OpenConfigWindow", "Open Configuration"),
          scope: m.restricted ? "world" : "client"
        }))
      : [];
    return [...settings, ...menus];
  }
  return [];
}

function normalizeConflictsList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.findings)) return raw.findings;
  return [];
}

function normalizeEdition(edition) {
  const raw = String(edition || "").trim().toLowerCase();
  if (!raw) return null;
  if (raw === "public") {
    return { label: hubLocalize("NYAHR_HUB.Edition.Public", "Open Source Full"), cls: "nhub-badge--ok" };
  }
  if (raw === "public-customizable") {
    return { label: hubLocalize("NYAHR_HUB.Edition.PublicCustomizable", "Customizable Engine"), cls: "nhub-badge--info" };
  }
  if (raw === "full-homebrew" || raw === "homebrew") {
    return { label: hubLocalize("NYAHR_HUB.Edition.FullHomebrew", "Full Homebrew"), cls: "nhub-badge--brass" };
  }
  return { label: edition, cls: "nhub-badge--muted" };
}

function normalizeCatalogState(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      entries: [],
      offline: false,
      fromCache: false,
      lastUpdated: null,
      error: ""
    };
  }
  const list =
    (Array.isArray(raw.comparison) && raw.comparison.length > 0 ? raw.comparison : null) ??
    (Array.isArray(raw.comparisons) && raw.comparisons.length > 0 ? raw.comparisons : null) ??
    (Array.isArray(raw.items) && raw.items.length > 0 ? raw.items : null) ??
    (Array.isArray(raw.entries) ? raw.entries : null) ??
    (Array.isArray(raw.modules) ? raw.modules : null) ??
    [];

  const entries = list.map((entry) => {
    const rawStatus = String(entry.updateStatus ?? entry.status ?? "").toLowerCase();
    let status = "not-installed";
    if (rawStatus === "update-available" || rawStatus === "update" || rawStatus === "outdated") {
      status = "update-available";
    } else if (rawStatus === "up-to-date" || rawStatus === "current" || rawStatus === "latest") {
      status = "up-to-date";
    } else if (rawStatus === "ahead") {
      status = "ahead";
    } else if (rawStatus === "local-only") {
      status = "local-only";
    }
    return {
      id: entry.id ?? entry.moduleId ?? "",
      title: entry.title ?? entry.name ?? entry.id ?? "",
      shortName: entry.shortName ?? entry.title ?? entry.id ?? "",
      category: entry.category ?? "tools-perf",
      description: entry.description ?? "",
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      status,
      installedVersion: entry.installedVersion ?? entry.localVersion ?? null,
      remoteVersion: entry.remoteVersion ?? entry.latestVersion ?? entry.version ?? null,
      releaseNotes: entry.releaseNotes ?? entry.changelog ?? entry.summary ?? "",
      manifestUrl: entry.manifestUrl ?? entry.manifest ?? "",
      repoUrl: entry.repository ?? entry.repoUrl ?? entry.githubUrl ?? entry.url ?? "",
      previewUrl: entry.previewUrl ?? entry.workbenchUrl ?? "",
      edition: entry.edition ?? "",
      sourceName: entry.sourceName ?? entry.source ?? ""
    };
  });

  const errorText =
    raw.error ??
    raw.errorMessage ??
    (Array.isArray(raw.errors) && raw.errors.length > 0
      ? raw.errors.map((e) => (typeof e === "string" ? e : e?.message ?? "")).filter(Boolean).join("; ")
      : "");

  return {
    entries,
    offline: Boolean(raw.offline || raw.isOffline),
    fromCache: Boolean(raw.fromCache || raw.cached),
    lastUpdated: raw.lastFetchedAt ?? raw.lastUpdated ?? raw.fetchedAt ?? raw.updatedAt ?? null,
    error: String(errorText || "")
  };
}

function normalizeSettingType(setting) {
  if (setting.isMenu || setting.kind === "menu" || setting.type === "menu") return "menu";
  if (setting.choices && typeof setting.choices === "object" && Object.keys(setting.choices).length > 0) {
    return "choices";
  }
  const t = setting.type;
  if (t === Boolean || String(t).toLowerCase() === "boolean" || typeof setting.value === "boolean") {
    return "boolean";
  }
  if (t === Number || String(t).toLowerCase() === "number" || typeof setting.value === "number") {
    return setting.range && typeof setting.range === "object" ? "range" : "number";
  }
  return "string";
}

function formatCacheStats(cacheStats) {
  if (cacheStats == null) return "-";
  if (typeof cacheStats === "string" || typeof cacheStats === "number") return String(cacheStats);
  if (typeof cacheStats === "object") {
    const parts = Object.entries(cacheStats)
      .slice(0, 3)
      .map(([k, v]) => `${k}:${v}`);
    return parts.length > 0 ? parts.join(" / ") : "-";
  }
  return String(cacheStats);
}

function formatCompat(compat) {
  if (compat == null) return { text: hubLocalize("NYAHR_HUB.Compat.Verified", "Verified"), cls: "nhub-badge--ok" };
  if (typeof compat === "string") {
    const low = compat.toLowerCase();
    const cls = low.includes("err") || low.includes("incompat")
      ? "nhub-badge--error"
      : low.includes("warn") || low.includes("unverified")
        ? "nhub-badge--warn"
        : "nhub-badge--ok";
    return { text: compat, cls };
  }
  if (typeof compat === "object") {
    const text =
      compat.label ??
      compat.message ??
      (compat.verified ? `v${compat.verified}` : hubLocalize("NYAHR_HUB.Compat.Declared", "Declared"));
    const cls = compat.ok === false ? "nhub-badge--warn" : "nhub-badge--ok";
    return { text, cls };
  }
  return { text: String(compat), cls: "nhub-badge--muted" };
}

function formatTimestamp(ts) {
  if (!ts) return hubLocalize("NYAHR_HUB.HealthTab.NotScannedYet", "Not scanned yet");
  try {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts);
    return d.toLocaleTimeString(getHubLocaleTag(), { hour12: false });
  } catch {
    return String(ts);
  }
}

function ensureState(state) {
  if (!state || typeof state !== "object") state = {};
  if (!VALID_TABS.has(state.activeTab)) state.activeTab = "deck";
  if (typeof state.deckSearch !== "string") state.deckSearch = "";
  if (typeof state.deckCategory !== "string") state.deckCategory = "all";
  if (typeof state.showAddCustom !== "boolean") state.showAddCustom = false;
  if (typeof state.customIdDraft !== "string") state.customIdDraft = "";
  if (typeof state.selectedSettingsModule !== "string") state.selectedSettingsModule = "";
  if (typeof state.settingsSearch !== "string") state.settingsSearch = "";
  if (typeof state.healthScanning !== "boolean") state.healthScanning = false;
  if (typeof state.showMarkdownPreview !== "boolean") state.showMarkdownPreview = false;
  if (typeof state.catalogFilter !== "string") state.catalogFilter = "all";
  if (typeof state.catalogSearch !== "string") state.catalogSearch = "";
  if (typeof state.catalogRefreshing !== "boolean") state.catalogRefreshing = false;
  if (typeof state.showAddSource !== "boolean") state.showAddSource = false;
  if (typeof state.newSourceName !== "string") state.newSourceName = "";
  if (typeof state.newSourceUrl !== "string") state.newSourceUrl = "";
  return state;
}

/**
 * Pure DOM renderer for the NYAHR Module Hub.
 * Shared identically by Foundry v14 ApplicationV2 and preview-workbench.html.
 *
 * @param {HTMLElement} containerEl
 * @param {object} controller
 * @param {object} [state]
 * @returns {object} state
 */
export function renderHubDOM(containerEl, controller, state = {}) {
  if (!containerEl || typeof document === "undefined") return state;
  const uiState = ensureState(state);

  const rerender = (focusSelector = null, selectionPos = null) => {
    renderHubDOM(containerEl, controller, uiState);
    if (focusSelector) {
      const target = containerEl.querySelector(focusSelector);
      if (target && typeof target.focus === "function") {
        target.focus();
        if (typeof selectionPos === "number" && typeof target.setSelectionRange === "function") {
          try {
            target.setSelectionRange(selectionPos, selectionPos);
          } catch {
            // Input type may not support selectionRange
          }
        }
      }
    }
  };

  const modules = Array.isArray(controller?.getModules?.()) ? controller.getModules() : [];
  const categories = getCategoryList(controller);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const conflicts = normalizeConflictsList(controller?.getConflicts?.());
  const catalog = normalizeCatalogState(controller?.getCatalogState?.());
  const auditReport = controller?.getLastHealthAudit?.() ?? null;
  const isGM = typeof controller?.isGM === "function" ? Boolean(controller.isGM()) : true;

  const installedCount = modules.length;
  const activeCount = modules.filter((m) => m.active !== false).length;
  const updatesCount = catalog.entries.filter((e) => e.status === "update-available").length;

  const auditModResults =
    auditReport?.modules ?? auditReport?.results ?? auditReport?.entries ?? [];
  const auditIssueModules = auditModResults.filter(
    (m) => m.ok === false || m.error || m.status === "error" || m.status === "warning" || (Array.isArray(m.warnings) && m.warnings.length > 0)
  ).length;
  const activeConflicts = normalizeConflictsList(auditReport?.conflicts ?? conflicts);
  const healthIssueCount =
    activeConflicts.filter((c) => c.severity === "error" || c.severity === "warning").length +
    auditIssueModules;

  // Ensure a valid selected module for Settings tab
  if (
    !uiState.selectedSettingsModule ||
    !modules.some((m) => m.id === uiState.selectedSettingsModule)
  ) {
    const firstActive = modules.find((m) => m.active !== false) ?? modules[0];
    uiState.selectedSettingsModule = firstActive?.id ?? "";
  }

  containerEl.classList.add("nyahr-hub-shell");

  const headerHtml = `
    <header class="nhub-header">
      <div class="nhub-brand">
        <div class="nhub-brand-emblem">${svgIcon("cubes")}</div>
        <div class="nhub-brand-text">
          <div class="nhub-brand-title">${escapeHtml(hubLocalize("NYAHR_HUB.Title", "NYAHR Ecosystem Module Hub"))}</div>
          <div class="nhub-brand-sub">${escapeHtml(hubLocalize("NYAHR_HUB.BrandSub", "NYAHR Module Hub · Command Deck & Diagnostics"))}</div>
        </div>
      </div>
      <div class="nhub-kpi-strip">
        <span class="nhub-kpi-pill nhub-kpi-pill--accent">${escapeHtml(hubLocalize("NYAHR_HUB.Deck.KpiInstalled", "Installed"))} <strong>${installedCount}</strong></span>
        <span class="nhub-kpi-pill nhub-kpi-pill--emerald">${escapeHtml(hubLocalize("NYAHR_HUB.Deck.KpiActive", "Active"))} <strong>${activeCount}</strong></span>
        <span class="nhub-kpi-pill ${updatesCount > 0 ? "nhub-kpi-pill--brass" : ""}">${escapeHtml(hubLocalize("NYAHR_HUB.Deck.KpiUpdates", "Updates"))} <strong>${updatesCount}</strong></span>
        <span class="nhub-kpi-pill ${healthIssueCount > 0 ? "nhub-kpi-pill--crimson" : "nhub-kpi-pill--emerald"}">${escapeHtml(hubLocalize("NYAHR_HUB.Deck.KpiHealthIssues", "Health Issues"))} <strong>${healthIssueCount}</strong></span>
      </div>
    </header>
    <nav class="nhub-nav" role="tablist">
      <button type="button" role="tab" class="nhub-tab-btn ${uiState.activeTab === "deck" ? "is-active" : ""}" data-nhub-tab="deck" aria-selected="${uiState.activeTab === "deck"}">
        ${svgIcon("cubes")}
        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Tabs.DeckFull", "Overview & Command Deck"))}</span>
        <span class="nhub-tab-badge">${installedCount}</span>
      </button>
      <button type="button" role="tab" class="nhub-tab-btn ${uiState.activeTab === "settings" ? "is-active" : ""}" data-nhub-tab="settings" aria-selected="${uiState.activeTab === "settings"}">
        ${svgIcon("sliders")}
        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Tabs.SettingsFull", "Aggregated Settings & Profiles"))}</span>
      </button>
      <button type="button" role="tab" class="nhub-tab-btn ${uiState.activeTab === "health" ? "is-active" : ""}" data-nhub-tab="health" aria-selected="${uiState.activeTab === "health"}">
        ${svgIcon("heartPulse")}
        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Tabs.HealthFull", "Health Audit & Conflict Diagnostics"))}</span>
        ${healthIssueCount > 0 ? `<span class="nhub-tab-badge nhub-tab-badge--danger">${healthIssueCount}</span>` : ""}
      </button>
      <button type="button" role="tab" class="nhub-tab-btn ${uiState.activeTab === "catalog" ? "is-active" : ""}" data-nhub-tab="catalog" aria-selected="${uiState.activeTab === "catalog"}">
        ${svgIcon("radar")}
        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Tabs.CatalogFull", "Online Catalog & Update Radar"))}</span>
        ${updatesCount > 0 ? `<span class="nhub-tab-badge nhub-tab-badge--warn">${updatesCount}</span>` : ""}
      </button>
    </nav>
    <main class="nhub-body ${uiState.activeTab === "settings" ? "nhub-body--split" : ""}" data-nhub-body></main>
  `;

  containerEl.innerHTML = headerHtml;

  // Tab navigation listeners
  containerEl.querySelectorAll("[data-nhub-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-nhub-tab");
      if (next && VALID_TABS.has(next) && next !== uiState.activeTab) {
        uiState.activeTab = next;
        rerender();
      }
    });
  });

  const bodyEl = containerEl.querySelector("[data-nhub-body]");
  if (!bodyEl) return uiState;

  if (uiState.activeTab === "deck") {
    renderDeckTab(bodyEl, { controller, uiState, modules, categories, categoryById, isGM, rerender });
  } else if (uiState.activeTab === "settings") {
    renderSettingsTab(bodyEl, { controller, uiState, modules, categoryById, isGM, rerender });
  } else if (uiState.activeTab === "health") {
    renderHealthTab(bodyEl, { controller, uiState, modules, auditReport, activeConflicts, rerender });
  } else {
    renderCatalogTab(bodyEl, { controller, uiState, catalog, categoryById, isGM, rerender });
  }

  return uiState;
}

/* ==========================================================================
 * TAB 1: Command Deck (Overview, Discovery Cards, Left Control Consolidation)
 * ========================================================================== */
function renderDeckTab(bodyEl, { controller, uiState, modules, categories, categoryById, isGM, rerender }) {
  const consolidating = Boolean(controller?.isConsolidatingControls?.());
  const q = uiState.deckSearch.trim().toLowerCase();

  const matchesSearch = (mod) => {
    if (!q) return true;
    const cat = categoryById.get(mod.category);
    const hay = [
      mod.id,
      mod.title,
      mod.shortName,
      mod.enShortName,
      resolveModuleShortName(mod),
      mod.description,
      mod.category,
      cat?.label,
      resolveCategoryLabel(cat)
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  };

  const searchMatched = modules.filter(matchesSearch);
  const filtered = uiState.deckCategory === "all"
    ? searchMatched
    : searchMatched.filter((m) => m.category === uiState.deckCategory);

  const countByCategory = new Map();
  for (const mod of searchMatched) {
    const cid = mod.category || "tools-perf";
    countByCategory.set(cid, (countByCategory.get(cid) ?? 0) + 1);
  }

  // Group filtered modules by category order
  const grouped = new Map();
  for (const cat of categories) {
    const items = filtered.filter((m) => (m.category || "tools-perf") === cat.id);
    if (items.length > 0) grouped.set(cat.id, { cat, items });
  }
  // Any uncategorized fallback
  const knownCatIds = new Set(categories.map((c) => c.id));
  const leftovers = filtered.filter((m) => !knownCatIds.has(m.category || "tools-perf"));
  if (leftovers.length > 0) {
    grouped.set("other", {
      cat: {
        id: "other",
        label: hubLocalize("NYAHR_HUB.Categories.Other", "Other Extensions"),
        labelKey: "NYAHR_HUB.Categories.Other",
        icon: "fa-solid fa-cubes",
        accent: "#64748b"
      },
      items: leftovers
    });
  }

  const addCustomFormHtml = uiState.showAddCustom
    ? `
      <div class="nhub-inline-form">
        <span style="font-weight:600;color:var(--nhub-ink-bright);">${escapeHtml(hubLocalize("NYAHR_HUB.Deck.AddCustomPrompt", "Enroll custom module ID:"))}</span>
        <input type="text" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.AddCustomPlaceholder", "Enter module ID from module.json, e.g. custom-tactical-pack"))}" value="${escapeHtml(uiState.customIdDraft)}" data-deck-custom-input />
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-deck-custom-submit>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.AddCustomSubmit", "Enroll"))}</button>
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--ghost" data-deck-custom-cancel>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.Cancel", "Cancel"))}</button>
      </div>
    `
    : "";

  const categoryChipsHtml = `
    <div class="nhub-chip-bar" role="group" aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.Categories.FilterAriaLabel", "Filter by category"))}">
      <button type="button" class="nhub-chip ${uiState.deckCategory === "all" ? "is-active" : ""}" data-deck-cat="all">
        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Categories.All", "All Categories"))}</span>
        <span class="nhub-chip-count">${searchMatched.length}</span>
      </button>
      ${categories
        .map((cat) => {
          const cnt = countByCategory.get(cat.id) ?? 0;
          return `
          <button type="button" class="nhub-chip ${uiState.deckCategory === cat.id ? "is-active" : ""}" data-deck-cat="${escapeHtml(cat.id)}">
            <span class="nhub-group-dot" style="--nhub-cat-accent:${escapeHtml(cat.accent ?? "#38bdf8")};"></span>
            <span>${escapeHtml(resolveCategoryLabel(cat))}</span>
            <span class="nhub-chip-count">${cnt}</span>
          </button>
        `;
        })
        .join("")}
    </div>
  `;

  const groupsHtml =
    grouped.size > 0
      ? [...grouped.values()]
          .map(({ cat, items }) => {
            const cardsHtml = items
              .map((mod) => {
                const isActive = mod.active !== false;
                const missingDeps = Array.isArray(mod.missingDependencies)
                  ? mod.missingDependencies
                  : Array.isArray(mod.missingDeps)
                    ? mod.missingDeps
                    : [];
                const tier = normalizeTier(mod);
                const edition = normalizeEdition(mod.edition);
                const accent = mod.accent || cat.accent || "#38bdf8";
                const actions = Array.isArray(mod.actions) ? mod.actions : [];
                const visibleActions = actions.filter((a) => !a.gmOnly || isGM);
                const docsUrl = mod.docsUrl || mod.readmeUrl || mod.readme || mod.url || "";
                const modShortName = resolveModuleShortName(mod);

                const statusBadge = missingDeps.length > 0
                  ? `<span class="nhub-badge nhub-badge--error">${escapeHtml(hubLocalize("NYAHR_HUB.Status.MissingDeps", "Missing Deps"))}</span>`
                  : isActive
                    ? `<span class="nhub-badge nhub-badge--active">${escapeHtml(hubLocalize("NYAHR_HUB.Status.Active", "Active"))}</span>`
                    : `<span class="nhub-badge nhub-badge--inactive">${escapeHtml(hubLocalize("NYAHR_HUB.Status.Inactive", "Inactive"))}</span>`;

                const missingDepsText = missingDeps.map((d) => (typeof d === "string" ? d : d.id ?? d.name)).join(", ");
                const depBanner = missingDeps.length > 0
                  ? `<div class="nhub-mod-dep-warn">${svgIcon("alert")} <span>${escapeHtml(hubFormat("NYAHR_HUB.Deck.MissingDepsLine", { deps: missingDepsText }, "Missing required dependencies: {deps}"))}</span></div>`
                  : "";

                const actionButtonsHtml = visibleActions
                  .slice(0, 3)
                  .map((act) => {
                    const actLabel = resolveActionLabel(act);
                    return `
                    <button type="button" class="nhub-btn nhub-btn--xs nhub-btn--primary" data-deck-action="${escapeHtml(act.id)}" data-deck-mod="${escapeHtml(mod.id)}" ${isActive ? "" : "disabled"} title="${escapeHtml(act.description ?? actLabel)}">
                      ${svgIcon("play")}
                      <span>${escapeHtml(actLabel)}</span>
                    </button>
                  `;
                  })
                  .join("");

                return `
                  <article class="nhub-mod-card ${isActive ? "" : "is-inactive"}" style="--nhub-card-accent:${escapeHtml(accent)};" data-mod-id="${escapeHtml(mod.id)}">
                    <div class="nhub-mod-card-head">
                      <div class="nhub-mod-identity">
                        <div class="nhub-mod-icon">${renderDynamicIcon(mod.icon || cat.icon, "cubes")}</div>
                        <div class="nhub-mod-titles">
                          <div class="nhub-mod-shortname" title="${escapeHtml(mod.title || modShortName || mod.id)}">${escapeHtml(modShortName || mod.title || mod.id)}</div>
                          <div class="nhub-mod-fulltitle" title="${escapeHtml(mod.title || "")}">${escapeHtml(mod.title || mod.id)}</div>
                          <div class="nhub-mod-id-row">
                            <span>${escapeHtml(mod.id)}</span>
                            <span>·</span>
                            <span>v${escapeHtml(mod.version || "0.0.0")}</span>
                          </div>
                        </div>
                      </div>
                      ${statusBadge}
                    </div>
                    <div class="nhub-mod-badges">
                      <span class="nhub-badge ${tier.cls}">${escapeHtml(tier.label)}</span>
                      ${edition ? `<span class="nhub-badge ${edition.cls}">${escapeHtml(edition.label)}</span>` : ""}
                      ${mod.hasMcpHealthCheck || mod.hasHealthCheck || mod.supportsHealthCheck ? `<span class="nhub-badge nhub-badge--mono">MCP</span>` : ""}
                    </div>
                    ${depBanner}
                    <div class="nhub-mod-actions">
                      ${actionButtonsHtml}
                      <span class="nhub-mod-actions-spacer"></span>
                      <button type="button" class="nhub-btn nhub-btn--xs" data-deck-jump-settings="${escapeHtml(mod.id)}" title="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.JumpToSettingsTooltip", "Jump to aggregated settings for this module"))}">
                        ${svgIcon("sliders")}
                        <span>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.JumpToSettings", "Settings"))}</span>
                      </button>
                      ${docsUrl ? `<a class="nhub-btn nhub-btn--xs nhub-btn--ghost" href="${escapeHtml(docsUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.OpenDocsTooltip", "Open documentation or repository"))}">${svgIcon("book")}<span>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.OpenDocs", "Docs"))}</span></a>` : ""}
                      ${tier.key === "custom" || mod.isCustomManaged ? `<button type="button" class="nhub-btn nhub-btn--xs nhub-btn--danger" data-deck-remove-custom="${escapeHtml(mod.id)}" title="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.RemoveCustomTooltip", "Remove this module from custom management"))}">${svgIcon("trash")}</button>` : ""}
                    </div>
                  </article>
                `;
              })
              .join("");

            return `
              <section class="nhub-group-section">
                <div class="nhub-group-header">
                  <div class="nhub-group-title">
                    <span class="nhub-group-dot" style="--nhub-cat-accent:${escapeHtml(cat.accent ?? "#38bdf8")};"></span>
                    <span>${escapeHtml(resolveCategoryLabel(cat))}</span>
                    <span class="nhub-badge nhub-badge--mono">${items.length}</span>
                  </div>
                </div>
                <div class="nhub-card-grid">${cardsHtml}</div>
              </section>
            `;
          })
          .join("")
      : `<div class="nhub-empty"><div>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.EmptyFiltered", "No NYAHR ecosystem modules match the current filter."))}</div><button type="button" class="nhub-btn nhub-btn--sm" data-deck-reset-filters>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.ResetFilters", "Reset Filters"))}</button></div>`;

  bodyEl.innerHTML = `
    <div class="nhub-toolbar">
      <div class="nhub-search-wrap">
        <span class="nhub-search-icon">${svgIcon("search")}</span>
        <input type="text" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.SearchPlaceholderFull", "Search module title, short name, ID, or category..."))}" value="${escapeHtml(uiState.deckSearch)}" data-deck-search />
        ${uiState.deckSearch ? `<button type="button" class="nhub-search-clear" data-deck-search-clear aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.ClearSearch", "Clear search"))}">${svgIcon("close")}</button>` : ""}
      </div>
      <div class="nhub-toolbar-group">
        <label class="nhub-switch" title="${escapeHtml(hubLocalize("NYAHR_HUB.Deck.ConsolidateTooltip", "Safely gather NYAHR left scene control buttons into a single floating tactical toolbox; restore native layout anytime."))}">
          <input type="checkbox" data-deck-consolidate ${consolidating ? "checked" : ""} />
          <span class="nhub-switch-track"></span>
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.ConsolidateToggle", "Consolidate Sidebar Controls"))}</span>
        </label>
        <button type="button" class="nhub-btn nhub-btn--sm ${consolidating ? "nhub-btn--primary" : ""}" data-deck-open-toolbox>
          ${svgIcon("toolbox")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.OpenToolbox", "Tactical Toolbox"))}</span>
        </button>
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--brass" data-deck-add-custom-toggle>
          ${svgIcon("plus")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.AddCustomModule", "Manage Custom Module ID"))}</span>
        </button>
      </div>
    </div>
    ${addCustomFormHtml}
    ${categoryChipsHtml}
    ${groupsHtml}
  `;

  // Bind Deck interactions
  bodyEl.querySelector("[data-deck-search]")?.addEventListener("input", (event) => {
    uiState.deckSearch = event.target.value;
    rerender("[data-deck-search]", event.target.selectionStart);
  });

  bodyEl.querySelector("[data-deck-search-clear]")?.addEventListener("click", () => {
    uiState.deckSearch = "";
    rerender("[data-deck-search]", 0);
  });

  bodyEl.querySelector("[data-deck-consolidate]")?.addEventListener("change", async (event) => {
    const enabled = Boolean(event.target.checked);
    if (typeof controller?.setConsolidatingControls === "function") {
      await controller.setConsolidatingControls(enabled);
    }
    rerender();
  });

  bodyEl.querySelector("[data-deck-open-toolbox]")?.addEventListener("click", (event) => {
    toggleQuickLauncherPopover(controller, event.currentTarget);
  });

  bodyEl.querySelector("[data-deck-add-custom-toggle]")?.addEventListener("click", () => {
    uiState.showAddCustom = !uiState.showAddCustom;
    rerender(uiState.showAddCustom ? "[data-deck-custom-input]" : null);
  });

  bodyEl.querySelector("[data-deck-custom-input]")?.addEventListener("input", (event) => {
    uiState.customIdDraft = event.target.value;
  });

  bodyEl.querySelector("[data-deck-custom-input]")?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      await submitCustomModule();
    }
  });

  const submitCustomModule = async () => {
    const modId = uiState.customIdDraft.trim();
    if (!modId) {
      controller?.notify?.("warn", hubLocalize("NYAHR_HUB.Deck.CustomIdRequired", "Please enter a module ID to enroll."));
      return;
    }
    if (typeof controller?.addCustomModule === "function") {
      await controller.addCustomModule(modId);
    }
    uiState.customIdDraft = "";
    uiState.showAddCustom = false;
    rerender();
  };

  bodyEl.querySelector("[data-deck-custom-submit]")?.addEventListener("click", submitCustomModule);
  bodyEl.querySelector("[data-deck-custom-cancel]")?.addEventListener("click", () => {
    uiState.showAddCustom = false;
    rerender();
  });

  bodyEl.querySelectorAll("[data-deck-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      uiState.deckCategory = btn.getAttribute("data-deck-cat") || "all";
      rerender();
    });
  });

  bodyEl.querySelector("[data-deck-reset-filters]")?.addEventListener("click", () => {
    uiState.deckSearch = "";
    uiState.deckCategory = "all";
    rerender();
  });

  bodyEl.querySelectorAll("[data-deck-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const modId = btn.getAttribute("data-deck-mod");
      const actId = btn.getAttribute("data-deck-action");
      if (modId && actId && typeof controller?.invokeModuleAction === "function") {
        await controller.invokeModuleAction(modId, actId);
      }
    });
  });

  bodyEl.querySelectorAll("[data-deck-jump-settings]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const modId = btn.getAttribute("data-deck-jump-settings");
      if (modId) {
        uiState.selectedSettingsModule = modId;
        uiState.settingsSearch = "";
        uiState.activeTab = "settings";
        rerender();
      }
    });
  });

  bodyEl.querySelectorAll("[data-deck-remove-custom]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const modId = btn.getAttribute("data-deck-remove-custom");
      if (modId && typeof controller?.removeCustomModule === "function") {
        await controller.removeCustomModule(modId);
        rerender();
      }
    });
  });
}

/* ==========================================================================
 * TAB 2: Aggregated Settings, Cross-Module Search, Quality Presets & Profiles
 * ========================================================================== */
function renderSettingsTab(bodyEl, { controller, uiState, modules, categoryById, isGM, rerender }) {
  const activePreset = String(controller?.getActiveQualityPreset?.() ?? "").toLowerCase();
  const searchQuery = uiState.settingsSearch.trim();
  const isCrossSearch = searchQuery.length > 0;

  const sortedModules = [...modules].sort((a, b) => {
    const actDiff = (b.active !== false ? 1 : 0) - (a.active !== false ? 1 : 0);
    if (actDiff !== 0) return actDiff;
    return String(resolveModuleShortName(a) || a.id).localeCompare(
      String(resolveModuleShortName(b) || b.id),
      getHubLocaleTag()
    );
  });

  const displayedSettings = isCrossSearch
    ? normalizeModuleSettingsList(controller?.searchSettings?.(searchQuery))
    : uiState.selectedSettingsModule
      ? normalizeModuleSettingsList(controller?.listModuleSettings?.(uiState.selectedSettingsModule))
      : [];

  const selectedMod = modules.find((m) => m.id === uiState.selectedSettingsModule) ?? null;

  const renderSettingRow = (setting) => {
    const modId = setting.moduleId ?? setting.namespace ?? uiState.selectedSettingsModule;
    const modObj = modules.find((m) => m.id === modId);
    const modLabel =
      setting.moduleShortName ??
      setting.moduleTitle ??
      (modObj ? resolveModuleShortName(modObj) : modId);
    const key = setting.key ?? "";
    const scope = setting.scope ?? "world";
    const readOnly = (scope === "world" || setting.restricted || setting.gmOnly) && !isGM;
    const controlType = normalizeSettingType(setting);
    const dataAttrs = `data-set-mod="${escapeHtml(modId)}" data-set-key="${escapeHtml(key)}"`;

    let controlHtml = "";
    if (controlType === "menu") {
      const menuKey = setting.menuKey ?? key;
      controlHtml = `
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-set-open-menu="${escapeHtml(menuKey)}" data-set-mod="${escapeHtml(modId)}" ${readOnly ? "disabled" : ""}>
          ${svgIcon("sliders")}
          <span>${escapeHtml(setting.buttonLabel ?? hubLocalize("NYAHR_HUB.SettingsTab.OpenConfigWindow", "Open Configuration"))}</span>
        </button>
      `;
    } else if (controlType === "boolean") {
      controlHtml = `
        <label class="nhub-switch">
          <input type="checkbox" ${setting.value ? "checked" : ""} ${readOnly ? "disabled" : ""} data-set-bool ${dataAttrs} />
          <span class="nhub-switch-track"></span>
          <span>${escapeHtml(setting.value ? hubLocalize("NYAHR_HUB.SettingsTab.StateEnabled", "Enabled") : hubLocalize("NYAHR_HUB.SettingsTab.StateDisabled", "Disabled"))}</span>
        </label>
      `;
    } else if (controlType === "choices") {
      const entries = Array.isArray(setting.choices)
        ? setting.choices.map((c) => [String(c.value ?? c), String(c.label ?? c)])
        : Object.entries(setting.choices ?? {});
      const isNum = setting.type === Number || typeof setting.value === "number";
      controlHtml = `
        <select class="nhub-select" ${readOnly ? "disabled" : ""} data-set-choice data-set-numeric="${isNum ? "1" : "0"}" ${dataAttrs}>
          ${entries
            .map(
              ([val, label]) =>
                `<option value="${escapeHtml(val)}" ${String(setting.value) === String(val) ? "selected" : ""}>${escapeHtml(label)}</option>`
            )
            .join("")}
        </select>
      `;
    } else if (controlType === "range") {
      const min = setting.range?.min ?? 0;
      const max = setting.range?.max ?? 100;
      const step = setting.range?.step ?? 1;
      const numVal = Number(setting.value ?? min);
      controlHtml = `
        <div class="nhub-range-wrap">
          <input type="range" min="${escapeHtml(min)}" max="${escapeHtml(max)}" step="${escapeHtml(step)}" value="${escapeHtml(numVal)}" ${readOnly ? "disabled" : ""} data-set-range ${dataAttrs} />
          <span class="nhub-range-val" data-set-range-label>${escapeHtml(numVal)}</span>
        </div>
      `;
    } else if (controlType === "number") {
      controlHtml = `
        <input type="number" class="nhub-input" value="${escapeHtml(setting.value ?? 0)}" ${readOnly ? "disabled" : ""} data-set-number ${dataAttrs} />
      `;
    } else {
      const strVal = typeof setting.value === "object" && setting.value !== null
        ? JSON.stringify(setting.value)
        : String(setting.value ?? "");
      controlHtml = `
        <input type="text" class="nhub-input" value="${escapeHtml(strVal)}" ${readOnly ? "disabled" : ""} data-set-string ${dataAttrs} />
      `;
    }

    return `
      <div class="nhub-setting-row">
        <div class="nhub-setting-info">
          <div class="nhub-setting-title-line">
            ${isCrossSearch ? `<span class="nhub-badge nhub-badge--accent">${escapeHtml(modLabel)}</span>` : ""}
            <span class="nhub-setting-name">${escapeHtml(setting.name ?? setting.label ?? key)}</span>
            <span class="nhub-badge ${scope === "world" ? "nhub-badge--brass" : "nhub-badge--muted"}">${escapeHtml(scope === "world" ? hubLocalize("NYAHR_HUB.SettingsTab.WorldScope", "World") : hubLocalize("NYAHR_HUB.SettingsTab.ClientScope", "Client"))}</span>
            ${readOnly ? `<span class="nhub-badge nhub-badge--muted">${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.GmOnlyBadge", "GM Only"))}</span>` : ""}
            ${setting.requiresReload ? `<span class="nhub-badge nhub-badge--warn">${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.RequiresReloadBadge", "Reload Required"))}</span>` : ""}
          </div>
          ${setting.hint || setting.description ? `<div class="nhub-setting-hint">${escapeHtml(setting.hint ?? setting.description)}</div>` : ""}
          <div class="nhub-setting-key">${escapeHtml(modId)}.${escapeHtml(key)}</div>
        </div>
        <div class="nhub-setting-control">${controlHtml}</div>
      </div>
    `;
  };

  const navItemsHtml = sortedModules
    .map((mod) => {
      const active = !isCrossSearch && mod.id === uiState.selectedSettingsModule;
      const catAccent = mod.accent || categoryById.get(mod.category)?.accent || "#38bdf8";
      const modSettings = typeof controller?.listModuleSettings === "function"
        ? normalizeModuleSettingsList(controller.listModuleSettings(mod.id))
        : [];
      const count = modSettings.length > 0 ? modSettings.length : (mod.settingCount ?? mod.settingsCount ?? 0);
      return `
        <button type="button" class="nhub-settings-nav-item ${active ? "is-active" : ""}" data-set-nav="${escapeHtml(mod.id)}">
          <span class="nhub-settings-nav-name">
            <span class="nhub-group-dot" style="--nhub-cat-accent:${escapeHtml(catAccent)};"></span>
            <span>${escapeHtml(resolveModuleShortName(mod) || mod.title || mod.id)}</span>
          </span>
          <span class="nhub-badge nhub-badge--mono">${count}</span>
        </button>
      `;
    })
    .join("");

  const quickKeywords = [
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Quality", "quality"),
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Particles", "particle"),
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Audio", "audio"),
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Animation", "animation"),
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Cover", "cover"),
    hubLocalize("NYAHR_HUB.SettingsTab.QuickKeywords.Theme", "theme")
  ];

  bodyEl.innerHTML = `
    <div class="nhub-preset-bar">
      <div class="nhub-preset-group" role="group" aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.PresetGroupAria", "Ecosystem quality preset"))}">
        <span class="nhub-preset-label">${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.PresetLabel", "Ecosystem Preset:"))}</span>
        <button type="button" class="nhub-preset-btn ${activePreset === "ultra" ? "is-active" : ""}" data-preset="ultra">
          ${svgIcon("star")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.QualityPresets.UltraBtn", "Ultra"))}</span>
        </button>
        <button type="button" class="nhub-preset-btn ${activePreset === "balanced" ? "is-active" : ""}" data-preset="balanced">
          ${svgIcon("scale")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.QualityPresets.BalancedBtn", "Balanced"))}</span>
        </button>
        <button type="button" class="nhub-preset-btn ${activePreset === "eco" ? "is-active" : ""}" data-preset="eco">
          ${svgIcon("leaf")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.QualityPresets.EcoBtn", "Eco / Static"))}</span>
        </button>
      </div>
      <div class="nhub-preset-group">
        <button type="button" class="nhub-btn nhub-btn--sm" data-set-export-profile>
          ${svgIcon("download")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.ExportProfile", "Export Profile JSON"))}</span>
        </button>
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-set-import-profile>
          ${svgIcon("upload")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.ImportProfile", "Import & Preview Diff"))}</span>
        </button>
      </div>
    </div>

    <div class="nhub-toolbar">
      <div class="nhub-search-wrap">
        <span class="nhub-search-icon">${svgIcon("search")}</span>
        <input type="text" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.GlobalSearchPlaceholder", "Search settings across all NYAHR modules (e.g. quality, particle, audio, keybind)..."))}" value="${escapeHtml(uiState.settingsSearch)}" data-set-global-search />
        ${uiState.settingsSearch ? `<button type="button" class="nhub-search-clear" data-set-search-clear aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.ClearSearch", "Clear search"))}">${svgIcon("close")}</button>` : ""}
      </div>
      <div class="nhub-toolbar-group">
        ${quickKeywords
          .map(
            (kw) =>
              `<button type="button" class="nhub-chip ${uiState.settingsSearch === kw ? "is-active" : ""}" data-set-quick-kw="${escapeHtml(kw)}">${escapeHtml(kw)}</button>`
          )
          .join("")}
      </div>
    </div>

    <div class="nhub-settings-layout">
      <aside class="nhub-settings-sidebar" aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.SidebarAria", "Module settings navigation"))}">
        ${navItemsHtml || `<div class="nhub-empty" style="padding:12px;">${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.NoDiscoveredModules", "No discovered modules"))}</div>`}
      </aside>
      <section class="nhub-settings-main">
        <div class="nhub-settings-main-head">
          <div>
            <strong style="color:var(--nhub-ink-bright);font-size:13.5px;">
              ${isCrossSearch
                ? escapeHtml(hubFormat("NYAHR_HUB.SettingsTab.CrossSearchHeader", { query: searchQuery }, "Cross-module search: \"{query}\""))
                : escapeHtml(selectedMod?.title || resolveModuleShortName(selectedMod) || uiState.selectedSettingsModule || hubLocalize("NYAHR_HUB.SettingsTab.SelectModulePrompt", "Select a module on the left"))}
            </strong>
            <span class="nhub-badge nhub-badge--mono" style="margin-left:6px;">${escapeHtml(hubFormat("NYAHR_HUB.SettingsTab.ItemCount", { count: displayedSettings.length }, "{count} items"))}</span>
          </div>
          ${isCrossSearch ? `<button type="button" class="nhub-btn nhub-btn--xs nhub-btn--ghost" data-set-search-clear>${escapeHtml(hubLocalize("NYAHR_HUB.SettingsTab.BackToSingleModule", "Back to Single Module"))}</button>` : ""}
        </div>
        <div class="nhub-settings-list">
          ${displayedSettings.length > 0
            ? displayedSettings.map(renderSettingRow).join("")
            : `<div class="nhub-empty">${escapeHtml(isCrossSearch ? hubFormat("NYAHR_HUB.SettingsTab.NoSearchMatches", { query: searchQuery }, "No settings matching \"{query}\" were found across managed NYAHR modules.") : hubLocalize("NYAHR_HUB.SettingsTab.NoSettings", "No public configurable settings registered for this module."))}</div>`}
        </div>
      </section>
    </div>
  `;

  // Bind preset buttons
  bodyEl.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const presetId = btn.getAttribute("data-preset");
      if (!presetId || typeof controller?.applyQualityPreset !== "function") return;
      const result = await controller.applyQualityPreset(presetId);
      const changed = result?.changedCount ?? result?.appliedCount ?? result?.changes?.length ?? 0;
      const labelMap = {
        eco: hubLocalize("NYAHR_HUB.QualityPresets.EcoBtn", "Eco / Static"),
        balanced: hubLocalize("NYAHR_HUB.QualityPresets.BalancedBtn", "Balanced"),
        ultra: hubLocalize("NYAHR_HUB.QualityPresets.UltraBtn", "Ultra")
      };
      controller?.notify?.(
        "info",
        hubFormat(
          "NYAHR_HUB.Notifications.PresetApplied",
          { preset: labelMap[presetId] ?? presetId, count: changed },
          "Applied ecosystem quality preset \"{preset}\" ({count} setting(s) updated)."
        )
      );
      rerender();
    });
  });

  // Bind Profile Export / Import
  bodyEl.querySelector("[data-set-export-profile]")?.addEventListener("click", () => {
    if (typeof controller?.openProfileDialog === "function") {
      controller.openProfileDialog("export");
    } else {
      openProfileExportDialog(controller);
    }
  });

  bodyEl.querySelector("[data-set-import-profile]")?.addEventListener("click", () => {
    if (typeof controller?.openProfileDialog === "function") {
      controller.openProfileDialog("import");
    } else {
      openProfileImportDialog(controller, () => rerender());
    }
  });

  // Bind cross-module search
  bodyEl.querySelector("[data-set-global-search]")?.addEventListener("input", (event) => {
    uiState.settingsSearch = event.target.value;
    rerender("[data-set-global-search]", event.target.selectionStart);
  });

  bodyEl.querySelectorAll("[data-set-search-clear]").forEach((btn) => {
    btn.addEventListener("click", () => {
      uiState.settingsSearch = "";
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-quick-kw]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kw = btn.getAttribute("data-set-quick-kw") || "";
      uiState.settingsSearch = uiState.settingsSearch === kw ? "" : kw;
      rerender();
    });
  });

  // Bind sidebar module selector
  bodyEl.querySelectorAll("[data-set-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      uiState.selectedSettingsModule = btn.getAttribute("data-set-nav") || "";
      uiState.settingsSearch = "";
      rerender();
    });
  });

  // Bind live setting controls
  bodyEl.querySelectorAll("[data-set-bool]").forEach((input) => {
    input.addEventListener("change", async () => {
      const modId = input.getAttribute("data-set-mod");
      const key = input.getAttribute("data-set-key");
      await controller?.setSettingValue?.(modId, key, Boolean(input.checked));
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-choice]").forEach((select) => {
    select.addEventListener("change", async () => {
      const modId = select.getAttribute("data-set-mod");
      const key = select.getAttribute("data-set-key");
      const isNum = select.getAttribute("data-set-numeric") === "1";
      const val = isNum ? Number(select.value) : select.value;
      await controller?.setSettingValue?.(modId, key, val);
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-range]").forEach((range) => {
    range.addEventListener("input", () => {
      const label = range.closest(".nhub-range-wrap")?.querySelector("[data-set-range-label]");
      if (label) label.textContent = range.value;
    });
    range.addEventListener("change", async () => {
      const modId = range.getAttribute("data-set-mod");
      const key = range.getAttribute("data-set-key");
      await controller?.setSettingValue?.(modId, key, Number(range.value));
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-number]").forEach((input) => {
    input.addEventListener("change", async () => {
      const modId = input.getAttribute("data-set-mod");
      const key = input.getAttribute("data-set-key");
      await controller?.setSettingValue?.(modId, key, Number(input.value));
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-string]").forEach((input) => {
    input.addEventListener("change", async () => {
      const modId = input.getAttribute("data-set-mod");
      const key = input.getAttribute("data-set-key");
      await controller?.setSettingValue?.(modId, key, input.value);
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-set-open-menu]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const modId = btn.getAttribute("data-set-mod");
      const menuKey = btn.getAttribute("data-set-open-menu");
      if (typeof controller?.openSettingMenu === "function") {
        await controller.openSettingMenu(modId, menuKey);
      }
    });
  });
}

/* ==========================================================================
 * TAB 3: Full Ecosystem Health Audit & Conflict Diagnostics
 * ========================================================================== */
function renderHealthTab(bodyEl, { controller, uiState, modules, auditReport, activeConflicts, rerender }) {
  const results =
    (Array.isArray(auditReport?.modules) ? auditReport.modules : null) ??
    (Array.isArray(auditReport?.results) ? auditReport.results : null) ??
    (Array.isArray(auditReport?.entries) ? auditReport.entries : null) ??
    [];

  const totalScanned = results.length;
  const okCount = results.filter((r) => r.ok !== false && r.status !== "error" && r.status !== "warning").length;
  const warnErrCount = results.filter((r) => r.ok === false || r.status === "error" || r.status === "warning" || (Array.isArray(r.warnings) && r.warnings.length > 0)).length;
  const totalTickers = results.reduce((sum, r) => sum + (Number.isFinite(Number(r.activeTickers)) ? Number(r.activeTickers) : 0), 0);
  const totalWebgl = results.reduce((sum, r) => sum + (Number.isFinite(Number(r.webglContexts)) ? Number(r.webglContexts) : 0), 0);
  const conflictCount = activeConflicts.length;

  const markdownText = auditReport && typeof controller?.formatAuditMarkdown === "function"
    ? controller.formatAuditMarkdown(auditReport)
    : "";

  const matrixRowsHtml =
    results.length > 0
      ? results
          .map((row) => {
            const modId = row.moduleId ?? row.id ?? "";
            const modRef = modules.find((m) => m.id === modId);
            const title = row.shortName ?? row.title ?? (modRef ? resolveModuleShortName(modRef) : modId);
            const compat = formatCompat(row.compatibility ?? row.compatStatus ?? row.compat);
            const tickers = row.activeTickers ?? "-";
            const webgl = row.webglContexts ?? "-";
            const cacheStr = formatCacheStats(row.cacheStats);
            const warnings = Array.isArray(row.warnings) ? row.warnings : [];
            const errors = [
              ...(Array.isArray(row.errors) ? row.errors : []),
              ...(typeof row.error === "string" && row.error ? [row.error] : [])
            ];
            const allNotes = [...errors, ...warnings];

            let statusCls = "nhub-badge--ok";
            let statusLabel = hubLocalize("NYAHR_HUB.HealthTab.StatusOk", "OK");
            if (row.ok === false || row.status === "error" || errors.length > 0) {
              statusCls = "nhub-badge--error";
              statusLabel = hubLocalize("NYAHR_HUB.HealthTab.StatusError", "Error");
            } else if (row.status === "warning" || row.status === "warn" || warnings.length > 0) {
              statusCls = "nhub-badge--warn";
              statusLabel = hubLocalize("NYAHR_HUB.HealthTab.StatusWarning", "Warning");
            } else if (row.status === "no-mcp" || row.hasMcpHealthCheck === false || row.hasMcp === false || row.mcpSupported === false) {
              statusCls = "nhub-badge--muted";
              statusLabel = hubLocalize("NYAHR_HUB.HealthTab.StatusNoMcp", "Manifest Only");
            }

            return `
              <tr>
                <td>
                  <div style="font-weight:600;color:var(--nhub-ink-bright);">${escapeHtml(title)}</div>
                  <div class="nhub-mono" style="font-size:10.5px;color:var(--nhub-ink-muted);">${escapeHtml(modId)}</div>
                </td>
                <td class="nhub-mono">v${escapeHtml(row.version ?? modRef?.version ?? "0.0.0")}</td>
                <td><span class="nhub-badge ${compat.cls}">${escapeHtml(compat.text)}</span></td>
                <td class="nhub-mono" style="${Number(tickers) > 0 ? "color:var(--nhub-brass-bright);font-weight:700;" : ""}">${escapeHtml(tickers)}</td>
                <td class="nhub-mono">${escapeHtml(webgl)}</td>
                <td class="nhub-mono" style="color:var(--nhub-ink-secondary);">${escapeHtml(cacheStr)}</td>
                <td style="max-width:260px;font-size:11.5px;color:var(--nhub-ink-secondary);">${allNotes.length > 0 ? escapeHtml(allNotes.join("; ")) : "-"}</td>
                <td><span class="nhub-badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="8" style="text-align:center;color:var(--nhub-ink-muted);padding:20px;">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.MatrixEmpty", "Health audit has not been run yet. Click \"Run Ecosystem Health Audit\" above to sample api.mcp.healthCheck() metrics across NYAHR modules."))}</td></tr>`;

  const conflictsHtml =
    activeConflicts.length > 0
      ? activeConflicts
          .map((c) => {
            const sev = String(c.severity ?? "info").toLowerCase();
            const isAligned = sev === "info" && c.damagePipeline?.aligned === true;
            const cardCls = sev === "error"
              ? "nhub-conflict-card--error"
              : sev === "warning" || sev === "warn"
                ? "nhub-conflict-card--warning"
                : "nhub-conflict-card--info";
            const badgeCls = sev === "error"
              ? "nhub-badge--error"
              : sev === "warning" || sev === "warn"
                ? "nhub-badge--warn"
                : isAligned
                  ? "nhub-badge--ok"
                  : "nhub-badge--info";
            const sevText = sev === "error"
              ? hubLocalize("NYAHR_HUB.HealthTab.SeverityError", "Conflict Error")
              : sev === "warning" || sev === "warn"
                ? hubLocalize("NYAHR_HUB.HealthTab.SeverityWarning", "Compatibility Warning")
                : isAligned
                  ? hubLocalize("NYAHR_HUB.HealthTab.SeverityAligned", "Contract Aligned")
                  : hubLocalize("NYAHR_HUB.HealthTab.SeverityInfo", "Integration Advisory");
            const involved = Array.isArray(c.modules ?? c.involvedModules ?? c.affectedModules)
              ? (c.modules ?? c.involvedModules ?? c.affectedModules)
              : [];
            const recommendation = c.recommendation ?? c.advice ?? c.resolution ?? "";
            return `
              <div class="nhub-conflict-card ${cardCls}">
                <div class="nhub-conflict-head">
                  <div class="nhub-conflict-title">${escapeHtml(c.title ?? c.name ?? c.id ?? hubLocalize("NYAHR_HUB.HealthTab.DefaultRuleTitle", "Ecosystem Rule Advisory"))}</div>
                  <div class="nhub-toolbar-group">
                    ${involved.map((id) => `<span class="nhub-badge nhub-badge--mono">${escapeHtml(id)}</span>`).join("")}
                    <span class="nhub-badge ${badgeCls}">${escapeHtml(sevText)}</span>
                  </div>
                </div>
                <div style="font-size:12px;color:var(--nhub-ink);">${escapeHtml(c.message ?? c.description ?? c.summary ?? "")}</div>
                ${recommendation ? `<div class="nhub-conflict-rec"><strong>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.RecommendationLabel", "Recommendation:"))}</strong> ${escapeHtml(recommendation)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<div class="nhub-empty" style="padding:16px;">${svgIcon("checkCircle")}<div>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.NoConflicts", "No known module conflicts or high-risk duplicate mounts detected."))}</div></div>`;

  bodyEl.innerHTML = `
    <div class="nhub-toolbar">
      <div class="nhub-toolbar-group">
        <button type="button" class="nhub-btn nhub-btn--primary" data-health-run ${uiState.healthScanning ? "disabled" : ""}>
          ${svgIcon("heartPulse")}
          <span>${escapeHtml(uiState.healthScanning ? hubLocalize("NYAHR_HUB.HealthTab.Scanning", "Scanning Ecosystem...") : hubLocalize("NYAHR_HUB.HealthTab.RunAudit", "Run Ecosystem Health Audit"))}</span>
        </button>
        <button type="button" class="nhub-btn nhub-btn--brass" data-health-copy-md ${auditReport ? "" : "disabled"}>
          ${svgIcon("copy")}
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.CopyReport", "Copy Diagnostics Report (Markdown)"))}</span>
        </button>
        <button type="button" class="nhub-btn nhub-btn--ghost" data-health-toggle-md ${auditReport ? "" : "disabled"}>
          ${svgIcon("code")}
          <span>${escapeHtml(uiState.showMarkdownPreview ? hubLocalize("NYAHR_HUB.HealthTab.HideMarkdown", "Hide Markdown Preview") : hubLocalize("NYAHR_HUB.HealthTab.PreviewMarkdown", "Preview Sanitized Markdown"))}</span>
        </button>
      </div>
      <div class="nhub-mono" style="font-size:11.5px;color:var(--nhub-ink-muted);">
        ${escapeHtml(hubFormat("NYAHR_HUB.HealthTab.LastScan", { time: formatTimestamp(auditReport?.timestamp ?? auditReport?.generatedAt) }, "Last scan: {time}"))}
      </div>
    </div>

    <div class="nhub-summary-grid">
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatScanned", "Scanned Modules"))}</span>
        <span class="nhub-stat-value nhub-stat-value--accent">${totalScanned}</span>
      </div>
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatHealthy", "Healthy"))}</span>
        <span class="nhub-stat-value nhub-stat-value--ok">${okCount}</span>
      </div>
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatWarnErr", "Warnings / Errors"))}</span>
        <span class="nhub-stat-value ${warnErrCount > 0 ? "nhub-stat-value--error" : "nhub-stat-value--ok"}">${warnErrCount}</span>
      </div>
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatTickers", "Active Tickers"))}</span>
        <span class="nhub-stat-value ${totalTickers > 0 ? "nhub-stat-value--warn" : "nhub-stat-value--ok"}">${totalTickers}</span>
      </div>
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatWebgl", "WebGL Contexts"))}</span>
        <span class="nhub-stat-value">${totalWebgl}</span>
      </div>
      <div class="nhub-stat-box">
        <span class="nhub-stat-label">${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.StatConflicts", "Conflicts / Advisories"))}</span>
        <span class="nhub-stat-value ${conflictCount > 0 ? "nhub-stat-value--warn" : "nhub-stat-value--ok"}">${conflictCount}</span>
      </div>
    </div>

    ${uiState.showMarkdownPreview && markdownText ? `
      <section class="nhub-panel">
        <div class="nhub-panel-head">
          <div class="nhub-panel-title">${svgIcon("code")}<span>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.MarkdownPanelTitle", "Sanitized Diagnostics Report (Markdown)"))}</span></div>
        </div>
        <pre class="nhub-md-preview">${escapeHtml(markdownText)}</pre>
      </section>
    ` : ""}

    <section class="nhub-panel">
      <div class="nhub-panel-head">
        <div class="nhub-panel-title">${svgIcon("alert")}<span>${escapeHtml(hubFormat("NYAHR_HUB.HealthTab.ConflictsHeader", { count: conflictCount }, "Ecosystem Conflicts & Advisories ({count})"))}</span></div>
      </div>
      <div class="nhub-conflict-list">${conflictsHtml}</div>
    </section>

    <section class="nhub-panel">
      <div class="nhub-panel-head">
        <div class="nhub-panel-title">${svgIcon("heartPulse")}<span>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.MatrixHeader", "Ecosystem Diagnostics Matrix (api.mcp.healthCheck)"))}</span></div>
      </div>
      <div class="nhub-table-wrap">
        <table class="nhub-table">
          <thead>
            <tr>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColModule", "Module"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColVersion", "Version"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColCompat", "Compatibility"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColTickers", "Active Tickers"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColWebgl", "WebGL Contexts"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColCache", "Cache Stats"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColWarnings", "Warnings Summary"))}</th>
              <th>${escapeHtml(hubLocalize("NYAHR_HUB.HealthTab.ColStatus", "Status"))}</th>
            </tr>
          </thead>
          <tbody>${matrixRowsHtml}</tbody>
        </table>
      </div>
    </section>
  `;

  bodyEl.querySelector("[data-health-run]")?.addEventListener("click", async () => {
    if (uiState.healthScanning || typeof controller?.runHealthAudit !== "function") return;
    uiState.healthScanning = true;
    rerender();
    try {
      await controller.runHealthAudit();
      controller?.notify?.("info", hubLocalize("NYAHR_HUB.HealthTab.AuditCompleted", "Ecosystem health audit completed."));
    } catch (err) {
      controller?.notify?.(
        "error",
        hubFormat("NYAHR_HUB.HealthTab.AuditFailed", { error: err?.message ?? err }, "Health audit failed: {error}")
      );
    } finally {
      uiState.healthScanning = false;
      rerender();
    }
  });

  bodyEl.querySelector("[data-health-copy-md]")?.addEventListener("click", async () => {
    if (!auditReport || typeof controller?.formatAuditMarkdown !== "function") return;
    const md = controller.formatAuditMarkdown(auditReport);
    const ok = await copyToClipboard(md);
    if (ok) {
      controller?.notify?.("info", hubLocalize("NYAHR_HUB.Notifications.ReportCopied", "Sanitized Markdown diagnostics report copied to clipboard."));
    } else {
      uiState.showMarkdownPreview = true;
      controller?.notify?.(
        "warn",
        hubLocalize("NYAHR_HUB.HealthTab.ReportCopyFallback", "Clipboard access restricted. Expanded Markdown preview below for manual copy.")
      );
      rerender();
    }
  });

  bodyEl.querySelector("[data-health-toggle-md]")?.addEventListener("click", () => {
    uiState.showMarkdownPreview = !uiState.showMarkdownPreview;
    rerender();
  });
}

/* ==========================================================================
 * TAB 4: Remote Catalog, Update Radar & GM Custom Catalog Source Manager
 * ========================================================================== */
function renderCatalogTab(bodyEl, { controller, uiState, catalog, categoryById, isGM, rerender }) {
  const sources = Array.isArray(controller?.getCatalogSources?.()) ? controller.getCatalogSources() : [];
  const q = uiState.catalogSearch.trim().toLowerCase();

  const updateCount = catalog.entries.filter((e) => e.status === "update-available").length;
  const upToDateCount = catalog.entries.filter((e) => e.status === "up-to-date").length;
  const notInstalledCount = catalog.entries.filter((e) => e.status === "not-installed").length;

  const filtered = catalog.entries.filter((entry) => {
    if (uiState.catalogFilter !== "all" && entry.status !== uiState.catalogFilter) return false;
    if (!q) return true;
    const hay = [entry.id, entry.title, entry.shortName, entry.description, ...entry.tags]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const offlineBannerHtml = catalog.offline || catalog.error
    ? `
      <div class="nhub-banner nhub-banner--warn">
        <div class="nhub-toolbar-group">
          ${svgIcon("alert")}
          <span>
            ${escapeHtml(
              catalog.offline
                ? hubLocalize(
                    "NYAHR_HUB.CatalogTab.OfflineBannerFull",
                    "Currently offline or unable to reach remote catalog sources. Showing cached/built-in data without blocking Foundry."
                  )
                : hubFormat(
                    "NYAHR_HUB.CatalogTab.PartialErrorBanner",
                    { error: catalog.error },
                    "Remote catalog fetch partially restricted: {error}"
                  )
            )}
          </span>
        </div>
        ${catalog.fromCache
          ? `<span class="nhub-badge nhub-badge--brass">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.BadgeCached", "Cached Data"))}</span>`
          : `<span class="nhub-badge nhub-badge--warn">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.BadgeOffline", "Offline Fallback"))}</span>`}
      </div>
    `
    : "";

  const cardsHtml =
    filtered.length > 0
      ? filtered
          .map((entry) => {
            const cat = categoryById.get(entry.category);
            const isUpdate = entry.status === "update-available";
            const statusBadge = isUpdate
              ? `<span class="nhub-badge nhub-badge--warn">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.StatusUpdate", { installed: entry.installedVersion || "?", remote: entry.remoteVersion || "?" }, "Update v{installed} -> v{remote}"))}</span>`
              : entry.status === "up-to-date"
                ? `<span class="nhub-badge nhub-badge--ok">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.StatusUpToDate", { version: entry.installedVersion || entry.remoteVersion || "?" }, "Up to date v{version}"))}</span>`
                : entry.status === "ahead"
                  ? `<span class="nhub-badge nhub-badge--info">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.StatusAhead", { version: entry.installedVersion || "?" }, "Local ahead v{version}"))}</span>`
                  : entry.status === "local-only"
                    ? `<span class="nhub-badge nhub-badge--muted">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.StatusLocalOnly", { version: entry.installedVersion || "?" }, "Local only v{version}"))}</span>`
                    : `<span class="nhub-badge nhub-badge--accent">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.StatusNotInstalled", { version: entry.remoteVersion || "?" }, "Not installed · v{version}"))}</span>`;
            const ed = normalizeEdition(entry.edition);

            return `
              <article class="nhub-catalog-card ${isUpdate ? "nhub-catalog-card--update" : ""}">
                <div class="nhub-mod-card-head">
                  <div class="nhub-mod-titles">
                    <div class="nhub-mod-shortname">${escapeHtml(entry.shortName || entry.title || entry.id)}</div>
                    <div class="nhub-mod-id-row">
                      <span>${escapeHtml(entry.id)}</span>
                      ${cat ? `<span>·</span><span>${escapeHtml(resolveCategoryLabel(cat))}</span>` : ""}
                      ${entry.sourceName ? `<span>·</span><span>${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.SourcePrefix", { name: entry.sourceName }, "Source: {name}"))}</span>` : ""}
                    </div>
                  </div>
                  ${statusBadge}
                </div>
                <div style="font-size:12px;color:var(--nhub-ink-secondary);">${escapeHtml(entry.description || hubLocalize("NYAHR_HUB.CatalogTab.NoDescription", "No description available."))}</div>
                <div class="nhub-mod-badges">
                  ${ed ? `<span class="nhub-badge ${ed.cls}">${escapeHtml(ed.label)}</span>` : ""}
                  ${entry.tags.slice(0, 4).map((t) => `<span class="nhub-badge">${escapeHtml(t)}</span>`).join("")}
                </div>
                ${entry.releaseNotes ? `<div class="nhub-catalog-notes"><strong>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.ReleaseNotesLabel", "Release Notes:"))}</strong> ${escapeHtml(entry.releaseNotes)}</div>` : ""}
                <div class="nhub-mod-actions">
                  ${entry.manifestUrl ? `
                    <button type="button" class="nhub-btn nhub-btn--xs nhub-btn--primary" data-cat-copy-manifest="${escapeHtml(entry.manifestUrl)}">
                      ${svgIcon("copy")}
                      <span>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.CopyManifest", "Copy Manifest URL"))}</span>
                    </button>
                  ` : ""}
                  ${entry.repoUrl ? `
                    <a class="nhub-btn nhub-btn--xs" href="${escapeHtml(entry.repoUrl)}" target="_blank" rel="noopener noreferrer">
                      ${svgIcon("external")}
                      <span>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.OpenRepo", "GitHub Repo"))}</span>
                    </a>
                  ` : ""}
                  ${entry.previewUrl ? `
                    <a class="nhub-btn nhub-btn--xs nhub-btn--brass" href="${escapeHtml(entry.previewUrl)}" target="_blank" rel="noopener noreferrer">
                      ${svgIcon("globe")}
                      <span>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.OpenPreview", "Live Preview"))}</span>
                    </a>
                  ` : ""}
                </div>
              </article>
            `;
          })
          .join("")
      : `<div class="nhub-empty">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.EmptyFiltered", "No catalog entries match the current filter. Click \"Refresh Catalog\" to fetch the latest manifest list."))}</div>`;

  const sourceRowsHtml = sources.length > 0
    ? sources
        .map(
          (src, idx) => `
          <div class="nhub-source-row">
            <div style="display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 240px;">
              <div style="display:flex;align-items:center;gap:6px;">
                <strong style="color:var(--nhub-ink-bright);font-size:12px;">${escapeHtml(src.name || src.id || hubFormat("NYAHR_HUB.CatalogTab.DefaultSourceName", { index: idx + 1 }, "Catalog Source #{index}"))}</strong>
                ${src.builtin
                  ? `<span class="nhub-badge nhub-badge--info">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.BadgeBuiltin", "Built-in"))}</span>`
                  : `<span class="nhub-badge nhub-badge--violet">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.BadgeCustom", "Custom"))}</span>`}
              </div>
              <div class="nhub-mono" style="font-size:11px;color:var(--nhub-ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(src.url)}</div>
            </div>
            <div class="nhub-toolbar-group">
              <label class="nhub-switch">
                <input type="checkbox" ${src.enabled !== false ? "checked" : ""} ${isGM ? "" : "disabled"} data-cat-source-toggle="${idx}" />
                <span class="nhub-switch-track"></span>
                <span>${escapeHtml(src.enabled !== false ? hubLocalize("NYAHR_HUB.CatalogTab.ToggleEnabled", "Enabled") : hubLocalize("NYAHR_HUB.CatalogTab.ToggleDisabled", "Disabled"))}</span>
              </label>
              ${!src.builtin && isGM ? `<button type="button" class="nhub-btn nhub-btn--xs nhub-btn--danger" data-cat-source-remove="${idx}">${svgIcon("trash")}</button>` : ""}
            </div>
          </div>
        `
        )
        .join("")
    : `<div class="nhub-empty" style="padding:12px;">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.NoSources", "No remote catalog sources configured yet."))}</div>`;

  const addSourceFormHtml = uiState.showAddSource && isGM
    ? `
      <div class="nhub-inline-form">
        <input type="text" class="nhub-input" style="flex:0 1 180px;" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.SourceNamePlaceholder", "Source name (e.g. Community Mirror)"))}" value="${escapeHtml(uiState.newSourceName)}" data-cat-src-name />
        <input type="url" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.SourceUrlPlaceholder", "catalog.json URL (e.g. https://example.org/catalog.json)"))}" value="${escapeHtml(uiState.newSourceUrl)}" data-cat-src-url />
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-cat-src-save>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.AddSourceSubmit", "Add Source"))}</button>
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--ghost" data-cat-src-cancel>${escapeHtml(hubLocalize("NYAHR_HUB.Deck.Cancel", "Cancel"))}</button>
      </div>
    `
    : "";

  bodyEl.innerHTML = `
    <div class="nhub-toolbar">
      <div class="nhub-search-wrap">
        <span class="nhub-search-icon">${svgIcon("search")}</span>
        <input type="text" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.SearchPlaceholder", "Search remote catalog modules, tags, or descriptions..."))}" value="${escapeHtml(uiState.catalogSearch)}" data-cat-search />
      </div>
      <div class="nhub-toolbar-group">
        <span class="nhub-mono" style="font-size:11px;color:var(--nhub-ink-muted);">${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.UpdatedAt", { time: formatTimestamp(catalog.lastUpdated) }, "Updated: {time}"))}</span>
        <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-cat-refresh ${uiState.catalogRefreshing ? "disabled" : ""}>
          ${svgIcon("refresh")}
          <span>${escapeHtml(uiState.catalogRefreshing ? hubLocalize("NYAHR_HUB.CatalogTab.Refreshing", "Fetching Catalog...") : hubLocalize("NYAHR_HUB.CatalogTab.Refresh", "Refresh Catalog"))}</span>
        </button>
      </div>
    </div>

    ${offlineBannerHtml}

    <div class="nhub-chip-bar">
      <button type="button" class="nhub-chip ${uiState.catalogFilter === "all" ? "is-active" : ""}" data-cat-filter="all">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.FilterAll", "All"))} <span class="nhub-chip-count">${catalog.entries.length}</span></button>
      <button type="button" class="nhub-chip ${uiState.catalogFilter === "update-available" ? "is-active" : ""}" data-cat-filter="update-available">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.FilterUpdates", "Updates"))} <span class="nhub-chip-count">${updateCount}</span></button>
      <button type="button" class="nhub-chip ${uiState.catalogFilter === "up-to-date" ? "is-active" : ""}" data-cat-filter="up-to-date">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.FilterUpToDate", "Up to Date"))} <span class="nhub-chip-count">${upToDateCount}</span></button>
      <button type="button" class="nhub-chip ${uiState.catalogFilter === "not-installed" ? "is-active" : ""}" data-cat-filter="not-installed">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.FilterNotInstalled", "Not Installed"))} <span class="nhub-chip-count">${notInstalledCount}</span></button>
    </div>

    <div class="nhub-catalog-grid">${cardsHtml}</div>

    <section class="nhub-panel">
      <div class="nhub-panel-head">
        <div class="nhub-panel-title">${svgIcon("globe")}<span>${escapeHtml(hubFormat("NYAHR_HUB.CatalogTab.SourcesPanelTitle", { count: sources.length }, "Catalog Sources ({count})"))}</span></div>
        ${isGM ? `<button type="button" class="nhub-btn nhub-btn--xs nhub-btn--brass" data-cat-src-add-toggle>${svgIcon("plus")}<span>${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.AddCustomSource", "Add Custom Source"))}</span></button>` : `<span class="nhub-badge nhub-badge--muted">${escapeHtml(hubLocalize("NYAHR_HUB.CatalogTab.GmOnlyEdit", "GM Only"))}</span>`}
      </div>
      ${addSourceFormHtml}
      <div class="nhub-source-list">${sourceRowsHtml}</div>
    </section>
  `;

  bodyEl.querySelector("[data-cat-search]")?.addEventListener("input", (event) => {
    uiState.catalogSearch = event.target.value;
    rerender("[data-cat-search]", event.target.selectionStart);
  });

  bodyEl.querySelectorAll("[data-cat-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      uiState.catalogFilter = btn.getAttribute("data-cat-filter") || "all";
      rerender();
    });
  });

  bodyEl.querySelector("[data-cat-refresh]")?.addEventListener("click", async () => {
    if (uiState.catalogRefreshing || typeof controller?.refreshCatalog !== "function") return;
    uiState.catalogRefreshing = true;
    rerender();
    try {
      await controller.refreshCatalog({ force: true });
      controller?.notify?.("info", hubLocalize("NYAHR_HUB.CatalogTab.RefreshedNotice", "Remote catalog refreshed."));
    } catch (err) {
      controller?.notify?.(
        "warn",
        hubFormat("NYAHR_HUB.CatalogTab.RefreshFailedNotice", { error: err?.message ?? err }, "Catalog refresh failed: {error}")
      );
    } finally {
      uiState.catalogRefreshing = false;
      rerender();
    }
  });

  bodyEl.querySelectorAll("[data-cat-copy-manifest]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const url = btn.getAttribute("data-cat-copy-manifest") || "";
      const ok = await copyToClipboard(url);
      if (ok) {
        controller?.notify?.(
          "info",
          hubFormat("NYAHR_HUB.CatalogTab.ManifestCopiedUrl", { url }, "Copied manifest URL: {url}")
        );
      } else {
        controller?.notify?.(
          "warn",
          hubLocalize("NYAHR_HUB.CatalogTab.CopyFailedNotice", "Copy failed. Please check browser clipboard permissions.")
        );
      }
    });
  });

  bodyEl.querySelector("[data-cat-src-add-toggle]")?.addEventListener("click", () => {
    uiState.showAddSource = !uiState.showAddSource;
    rerender(uiState.showAddSource ? "[data-cat-src-name]" : null);
  });

  bodyEl.querySelector("[data-cat-src-name]")?.addEventListener("input", (event) => {
    uiState.newSourceName = event.target.value;
  });

  bodyEl.querySelector("[data-cat-src-url]")?.addEventListener("input", (event) => {
    uiState.newSourceUrl = event.target.value;
  });

  bodyEl.querySelector("[data-cat-src-cancel]")?.addEventListener("click", () => {
    uiState.showAddSource = false;
    rerender();
  });

  bodyEl.querySelector("[data-cat-src-save]")?.addEventListener("click", async () => {
    const name =
      uiState.newSourceName.trim() ||
      hubLocalize("NYAHR_HUB.CatalogTab.DefaultCustomSourceName", "Custom Catalog Source");
    const url = uiState.newSourceUrl.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      controller?.notify?.(
        "warn",
        hubLocalize("NYAHR_HUB.CatalogTab.InvalidSourceUrl", "Please enter a valid HTTP(S) catalog manifest URL.")
      );
      return;
    }
    const next = [
      ...sources,
      {
        id: `custom-${Date.now()}`,
        name,
        url,
        enabled: true,
        builtin: false
      }
    ];
    await controller?.setCatalogSources?.(next);
    uiState.newSourceName = "";
    uiState.newSourceUrl = "";
    uiState.showAddSource = false;
    controller?.notify?.(
      "info",
      hubFormat("NYAHR_HUB.CatalogTab.SourceAddedNotice", { name }, "Added catalog source: {name}")
    );
    rerender();
  });

  bodyEl.querySelectorAll("[data-cat-source-toggle]").forEach((input) => {
    input.addEventListener("change", async () => {
      const idx = Number(input.getAttribute("data-cat-source-toggle"));
      if (!Number.isInteger(idx) || idx < 0 || idx >= sources.length) return;
      const next = sources.map((s, i) => (i === idx ? { ...s, enabled: Boolean(input.checked) } : s));
      await controller?.setCatalogSources?.(next);
      rerender();
    });
  });

  bodyEl.querySelectorAll("[data-cat-source-remove]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.getAttribute("data-cat-source-remove"));
      if (!Number.isInteger(idx) || idx < 0 || idx >= sources.length) return;
      const next = sources.filter((_, i) => i !== idx);
      await controller?.setCatalogSources?.(next);
      controller?.notify?.(
        "info",
        hubLocalize("NYAHR_HUB.CatalogTab.SourceRemovedNotice", "Removed custom catalog source.")
      );
      rerender();
    });
  });
}

/* ==========================================================================
 * Foundry v14 ApplicationV2 Window Wrapper
 * ========================================================================== */
export class NyahrHubApp extends BaseApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "nyahr-hub-command-deck",
    classes: [HUB_APP_CLASS],
    tag: "div",
    position: {
      width: 1120,
      height: 760
    },
    window: {
      resizable: true,
      minimizable: true,
      icon: "fa-solid fa-cubes-stacked",
      title: "NYAHR_HUB.Title"
    }
  };

  constructor(controller = null, options = {}) {
    super(options);
    this.controller = controller;
    this.uiState = ensureState({ activeTab: options.tab ?? "deck" });
    this._shellEl = null;
  }

  setController(controller) {
    this.controller = controller;
  }

  setTab(tab) {
    if (VALID_TABS.has(tab)) {
      this.uiState.activeTab = tab;
    }
  }

  async _prepareContext() {
    return {
      controller: this.controller,
      uiState: this.uiState
    };
  }

  async _renderHTML() {
    const shell = document.createElement("div");
    shell.className = "nyahr-hub-shell";
    this._shellEl = shell;
    renderHubDOM(shell, this.controller, this.uiState);
    return shell;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async close(options) {
    this._shellEl = null;
    if (activeHubApp === this) {
      activeHubApp = null;
    }
    return super.close(options);
  }
}

function safeBringToFront(app) {
  if (!app || !app.element || typeof app.bringToFront !== "function") return;
  try {
    app.bringToFront();
  } catch {
    // Guard against Foundry v14 ApplicationV2 race when element is absent or detached
  }
}

export async function openHubApp(controller, tab = "deck") {
  const safeTab = VALID_TABS.has(tab) ? tab : "deck";
  if (!activeHubApp) {
    activeHubApp = new NyahrHubApp(controller, { tab: safeTab });
  } else {
    activeHubApp.setController(controller);
    activeHubApp.setTab(safeTab);
  }

  const app = activeHubApp;
  if (typeof app.render === "function") {
    await app.render({ force: true });
  }
  if (activeHubApp === app) {
    safeBringToFront(app);
  }
  return app;
}

export function getHubAppInstance() {
  return activeHubApp;
}
