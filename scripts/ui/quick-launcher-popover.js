/**
 * NYAHR Module Hub — Floating Quick Launcher Popover ("NYA Tactical Toolbox")
 *
 * Pure DOM popover shown when Scene Controls Consolidation is active (or previewed
 * in the offline workbench). Features:
 *   - Up to 3 pinned favorite tools for single-click access
 *   - Grouped NYA scene tools with subsystem accent indicators
 *   - Instant live keyword search
 *   - Direct button to open the full NYA Hub Command Deck
 *   - One-click toggle to restore native left sidebar scene controls
 */

import { hubFormat, hubLocalize } from "../i18n.js";

let activePopoverInstance = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderToolIcon(iconClass) {
  const cls = String(iconClass || "").trim();
  if (cls.includes("fort-awesome") || cls.includes("mountain") || cls.includes("map")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg></span>`;
  }
  if (cls.includes("shield")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>`;
  }
  if (cls.includes("crosshairs") || cls.includes("bullseye") || cls.includes("jet") || cls.includes("bomb")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg></span>`;
  }
  if (cls.includes("robot") || cls.includes("brain") || cls.includes("microchip")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/></svg></span>`;
  }
  if (cls.includes("store") || cls.includes("coins") || cls.includes("box") || cls.includes("briefcase")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></span>`;
  }
  if (cls.includes("wand") || cls.includes("sparkles") || cls.includes("ring") || cls.includes("fire")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>`;
  }
  if (cls.includes("light") || cls.includes("bolt") || cls.includes("camera") || cls.includes("video")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>`;
  }
  if (cls.includes("cubes") || cls.includes("layer")) {
    return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>`;
  }
  if (cls) {
    return `<i class="${escapeHtml(cls)} nhub-fa-icon" aria-hidden="true"></i>`;
  }
  return `<span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/></svg></span>`;
}

function normalizeTools(rawTools) {
  if (!Array.isArray(rawTools)) return [];
  return rawTools
    .filter((t) => t && typeof t === "object")
    .map((t, idx) => ({
      id: String(t.id ?? t.name ?? `tool-${idx}`),
      name: String(t.name ?? t.id ?? `tool-${idx}`),
      title: String(t.title ?? t.label ?? t.name ?? t.id ?? hubLocalize("NYAHR_HUB.Toolbox.UnnamedTool", "Unnamed Tool")),
      icon: String(t.icon ?? ""),
      moduleId: String(t.moduleId ?? ""),
      moduleShortName: String(
        t.moduleShortName ??
          t.groupLabel ??
          t.group ??
          t.moduleId ??
          hubLocalize("NYAHR_HUB.Toolbox.DefaultModuleGroup", "NYAHR Tools")
      ),
      group: String(
        t.groupLabel ??
          t.categoryLabel ??
          t.group ??
          hubLocalize("NYAHR_HUB.Toolbox.DefaultSceneGroup", "Scene Shortcuts")
      ),
      accent: String(t.accent ?? "#38bdf8"),
      active: Boolean(t.active),
      toggle: Boolean(t.toggle),
      actionId: t.actionId ?? null,
      raw: t
    }));
}

export class QuickLauncherPopover {
  constructor(controller, anchorEl = null) {
    this.controller = controller;
    this.anchorEl = anchorEl;
    this.searchQuery = "";
    this.element = null;
    this._onDocClick = null;
    this._onKeyDown = null;
    this._onResize = null;
  }

  open() {
    if (typeof document === "undefined") return this;
    this.close();

    const root = document.createElement("aside");
    root.className = "nyahr-hub-popover";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", hubLocalize("NYAHR_HUB.Controls.ToolboxTitle", "NYAHR Tactical Toolbox"));
    this.element = root;

    document.body.appendChild(root);
    this.render();
    this.positionPopover();

    this._onDocClick = (event) => {
      if (!this.element) return;
      const target = event.target;
      if (this.element.contains(target)) return;
      if (this.anchorEl && typeof this.anchorEl.contains === "function" && this.anchorEl.contains(target)) return;
      this.close();
    };
    this._onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      }
    };
    this._onResize = () => this.positionPopover();

    setTimeout(() => {
      if (this.element) {
        document.addEventListener("pointerdown", this._onDocClick);
        document.addEventListener("keydown", this._onKeyDown);
        window.addEventListener("resize", this._onResize);
      }
    }, 0);

    return this;
  }

  close() {
    if (this._onDocClick) {
      document.removeEventListener("pointerdown", this._onDocClick);
      this._onDocClick = null;
    }
    if (this._onKeyDown) {
      document.removeEventListener("keydown", this._onKeyDown);
      this._onKeyDown = null;
    }
    if (this._onResize && typeof window !== "undefined") {
      window.removeEventListener("resize", this._onResize);
      this._onResize = null;
    }
    if (this.element) {
      this.element.remove();
      this.element = null;
    }
    if (activePopoverInstance === this) {
      activePopoverInstance = null;
    }
  }

  positionPopover() {
    if (!this.element || typeof window === "undefined") return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = this.element.getBoundingClientRect();
    const popW = rect.width || 360;
    const popH = rect.height || 440;

    let left = 58;
    let top = 84;
    if (this.anchorEl && typeof this.anchorEl.getBoundingClientRect === "function") {
      const a = this.anchorEl.getBoundingClientRect();
      if (a.width > 0 || a.height > 0) {
        if (a.left < vw * 0.45) {
          left = a.right + 10;
          top = a.top;
        } else {
          left = a.left - popW - 10;
          top = a.bottom + 8;
        }
      }
    }

    left = Math.max(12, Math.min(left, vw - popW - 12));
    top = Math.max(12, Math.min(top, vh - popH - 12));

    this.element.style.left = `${Math.round(left)}px`;
    this.element.style.top = `${Math.round(top)}px`;
  }

  async _invokeTool(tool) {
    const ctrl = this.controller;
    try {
      if (typeof ctrl?.invokeToolboxTool === "function") {
        await ctrl.invokeToolboxTool(tool.id);
      } else if (typeof tool.raw?.invoke === "function") {
        await tool.raw.invoke();
      } else if (typeof tool.raw?.onClick === "function") {
        await tool.raw.onClick();
      } else if (typeof tool.raw?.onChange === "function") {
        await tool.raw.onChange(null, !tool.active);
      } else if (tool.moduleId && tool.actionId && typeof ctrl?.invokeModuleAction === "function") {
        await ctrl.invokeModuleAction(tool.moduleId, tool.actionId);
      } else {
        ctrl?.notify?.(
          "info",
          hubFormat("NYAHR_HUB.Toolbox.TriggeredNotice", { title: tool.title }, "Triggered tool: {title}")
        );
      }
    } catch (err) {
      ctrl?.notify?.(
        "error",
        hubFormat(
          "NYAHR_HUB.Toolbox.LaunchFailedNotice",
          { title: tool.title, error: err?.message ?? err },
          "Failed to launch tool ({title}): {error}"
        )
      );
    }
    this.render();
  }

  async _togglePin(toolId) {
    const ctrl = this.controller;
    const current = Array.isArray(ctrl?.getPinnedTools?.()) ? [...ctrl.getPinnedTools()] : [];
    const idx = current.indexOf(toolId);
    let next;
    if (idx >= 0) {
      next = current.filter((id) => id !== toolId);
    } else {
      next = [...current, toolId].slice(-3);
      if (current.length >= 3) {
        ctrl?.notify?.(
          "info",
          hubLocalize(
            "NYAHR_HUB.Toolbox.PinnedLimitNotice",
            "Up to 3 favorite tools can be pinned; replaced the oldest pin."
          )
        );
      }
    }
    if (typeof ctrl?.setPinnedTools === "function") {
      await ctrl.setPinnedTools(next);
    }
    this.render();
  }

  render() {
    if (!this.element) return;
    const ctrl = this.controller;
    const tools = normalizeTools(ctrl?.getToolboxTools?.() ?? []);
    const pinnedIds = Array.isArray(ctrl?.getPinnedTools?.()) ? ctrl.getPinnedTools().slice(0, 3) : [];
    const pinnedSet = new Set(pinnedIds);
    const consolidating = Boolean(ctrl?.isConsolidatingControls?.());

    const q = this.searchQuery.trim().toLowerCase();
    const filtered = q
      ? tools.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.moduleShortName.toLowerCase().includes(q) ||
            t.moduleId.toLowerCase().includes(q) ||
            t.group.toLowerCase().includes(q)
        )
      : tools;

    const pinnedTools = pinnedIds
      .map((id) => tools.find((t) => t.id === id))
      .filter(Boolean);

    const groups = new Map();
    for (const tool of filtered) {
      if (!groups.has(tool.group)) groups.set(tool.group, []);
      groups.get(tool.group).push(tool);
    }

    const pinnedSectionHtml =
      pinnedTools.length > 0 && !q
        ? `
          <div>
            <div class="nhub-pop-section-label">
              <span>${escapeHtml(hubFormat("NYAHR_HUB.Toolbox.PinnedCount", { count: pinnedTools.length }, "Pinned Favorites ({count}/3)"))}</span>
              <span>${escapeHtml(hubLocalize("NYAHR_HUB.Toolbox.ClickToLaunch", "Click to launch"))}</span>
            </div>
            <div class="nhub-pop-pinned-grid">
              ${pinnedTools
                .map(
                  (tool) => `
                <button type="button" class="nhub-pop-pin-card ${tool.active ? "is-active" : ""}" style="--nhub-tool-accent:${escapeHtml(tool.accent)};" data-pop-invoke="${escapeHtml(tool.id)}" title="${escapeHtml(tool.title)}">
                  <span style="color:var(--nhub-tool-accent);font-size:15px;">${renderToolIcon(tool.icon)}</span>
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;">${escapeHtml(tool.title)}</span>
                </button>
              `
                )
                .join("")}
            </div>
          </div>
        `
        : "";

    const groupsHtml =
      groups.size > 0
        ? [...groups.entries()]
            .map(
              ([groupName, items]) => `
            <div>
              <div class="nhub-pop-section-label">
                <span>${escapeHtml(groupName)}</span>
                <span>${items.length}</span>
              </div>
              <div class="nhub-pop-tool-list">
                ${items
                  .map((tool) => {
                    const isPinned = pinnedSet.has(tool.id);
                    return `
                    <div class="nhub-pop-tool-row" style="--nhub-tool-accent:${escapeHtml(tool.accent)};">
                      <button type="button" class="nhub-pop-tool-btn" data-pop-invoke="${escapeHtml(tool.id)}">
                        <span style="color:var(--nhub-tool-accent);">${renderToolIcon(tool.icon)}</span>
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(tool.title)}</span>
                        <span class="nhub-pop-tool-meta">${escapeHtml(tool.moduleShortName)}</span>
                      </button>
                      <button type="button" class="nhub-pop-pin-toggle ${isPinned ? "is-pinned" : ""}" data-pop-pin="${escapeHtml(tool.id)}" title="${escapeHtml(isPinned ? hubLocalize("NYAHR_HUB.Toolbox.UnpinTooltip", "Unpin favorite") : hubLocalize("NYAHR_HUB.Toolbox.PinTooltip", "Pin to top 3 favorites"))}">
                        <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg></span>
                      </button>
                    </div>
                  `;
                  })
                  .join("")}
              </div>
            </div>
          `
            )
            .join("")
        : `<div class="nhub-empty" style="padding:18px;">${escapeHtml(hubLocalize("NYAHR_HUB.Toolbox.EmptyMatched", "No matching NYAHR scene tools found."))}</div>`;

    const wasSearchFocused = this.element.querySelector("[data-pop-search]") === document.activeElement;
    const prevSelStart = wasSearchFocused ? this.element.querySelector("[data-pop-search]")?.selectionStart : null;

    this.element.innerHTML = `
      <div class="nhub-pop-head">
        <div class="nhub-pop-title">
          <span class="nhub-icon" style="color:var(--nhub-accent);" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
          <span>${escapeHtml(hubLocalize("NYAHR_HUB.Controls.ToolboxTitle", "NYAHR Tactical Toolbox"))}</span>
          <span class="nhub-badge nhub-badge--mono">${tools.length}</span>
        </div>
        <button type="button" class="nhub-btn nhub-btn--xs nhub-btn--ghost" data-pop-close aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.Toolbox.CloseAria", "Close toolbox"))}">
          <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></span>
        </button>
      </div>
      <div class="nhub-pop-search">
        <div class="nhub-search-wrap">
          <span class="nhub-search-icon nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
          <input type="text" class="nhub-input" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.Toolbox.SearchPlaceholder", "Filter tools or modules..."))}" value="${escapeHtml(this.searchQuery)}" data-pop-search />
        </div>
      </div>
      <div class="nhub-pop-body">
        ${pinnedSectionHtml}
        ${groupsHtml}
      </div>
      <div class="nhub-pop-foot">
        <button type="button" class="nhub-btn nhub-btn--xs nhub-btn--primary" data-pop-open-hub>
          ${escapeHtml(hubLocalize("NYAHR_HUB.Toolbox.OpenHub", "Open NYAHR Hub"))}
        </button>
        <button type="button" class="nhub-btn nhub-btn--xs ${consolidating ? "nhub-btn--brass" : "nhub-btn--ghost"}" data-pop-toggle-consolidate>
          ${escapeHtml(consolidating ? hubLocalize("NYAHR_HUB.Toolbox.RestoreNative", "Restore Native Sidebar") : hubLocalize("NYAHR_HUB.Toolbox.EnableConsolidation", "Enable Sidebar Consolidation"))}
        </button>
      </div>
    `;

    const searchInput = this.element.querySelector("[data-pop-search]");
    if (searchInput) {
      if (wasSearchFocused) {
        searchInput.focus();
        if (typeof prevSelStart === "number") {
          searchInput.setSelectionRange(prevSelStart, prevSelStart);
        }
      }
      searchInput.addEventListener("input", (event) => {
        this.searchQuery = event.target.value;
        this.render();
      });
    }

    this.element.querySelector("[data-pop-close]")?.addEventListener("click", () => this.close());

    this.element.querySelectorAll("[data-pop-invoke]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-pop-invoke");
        const tool = tools.find((t) => t.id === id);
        if (tool) this._invokeTool(tool);
      });
    });

    this.element.querySelectorAll("[data-pop-pin]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const id = btn.getAttribute("data-pop-pin");
        if (id) this._togglePin(id);
      });
    });

    this.element.querySelector("[data-pop-open-hub]")?.addEventListener("click", () => {
      this.close();
      if (typeof ctrl?.openHub === "function") {
        ctrl.openHub("deck");
      } else if (typeof globalThis.nyahrHub?.open === "function") {
        globalThis.nyahrHub.open("deck");
      }
    });

    this.element.querySelector("[data-pop-toggle-consolidate]")?.addEventListener("click", async () => {
      if (typeof ctrl?.setConsolidatingControls === "function") {
        await ctrl.setConsolidatingControls(!consolidating);
      }
      this.render();
    });
  }
}

export function toggleQuickLauncherPopover(controller, anchorEl = null) {
  if (activePopoverInstance) {
    const sameAnchor = anchorEl && activePopoverInstance.anchorEl === anchorEl;
    activePopoverInstance.close();
    if (sameAnchor) return null;
  }
  const popover = new QuickLauncherPopover(controller, anchorEl);
  activePopoverInstance = popover;
  return popover.open();
}

export function closeQuickLauncherPopover() {
  if (activePopoverInstance) {
    activePopoverInstance.close();
    activePopoverInstance = null;
  }
}
