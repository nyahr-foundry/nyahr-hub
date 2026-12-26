/**
 * NYAHR Module Hub — Ecosystem Profile Export & Import Dialog (Pure DOM)
 *
 * Provides:
 *   - openProfileExportDialog(controller): Snapshot inspection, copy-to-clipboard, and JSON download.
 *   - openProfileImportDialog(controller, onApplied): Paste or file upload -> dry-run diff table -> confirm apply.
 */

import { hubFormat, hubLocalize } from "../i18n.js";

let activeModalCleanup = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPreviewValue(val) {
  if (val === undefined) return "undefined";
  if (val === null) return "null";
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number") return String(val);
  if (typeof val === "string") return val.length > 48 ? `${val.slice(0, 45)}...` : val;
  try {
    const str = JSON.stringify(val);
    return str.length > 52 ? `${str.slice(0, 49)}...` : str;
  } catch {
    return String(val);
  }
}

async function copyTextToClipboard(text) {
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

function triggerJsonDownload(filename, jsonText) {
  if (typeof document === "undefined" || typeof Blob === "undefined") return false;
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function notify(controller, level, message) {
  if (typeof controller?.notify === "function") {
    controller.notify(level, message);
    return;
  }
  globalThis.ui?.notifications?.[level]?.(message);
}

function closeActiveModal() {
  if (typeof activeModalCleanup === "function") {
    const fn = activeModalCleanup;
    activeModalCleanup = null;
    fn();
  }
}

function mountModal({ title, iconSvg, bodyBuilder, footerBuilder }) {
  if (typeof document === "undefined") {
    return { close() {} };
  }
  closeActiveModal();

  const backdrop = document.createElement("div");
  backdrop.className = "nyahr-hub-modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");

  const modal = document.createElement("div");
  modal.className = "nyahr-hub-modal";

  const head = document.createElement("div");
  head.className = "nhub-modal-head";
  head.innerHTML = `
    <div class="nhub-modal-title">
      <span class="nhub-icon" aria-hidden="true">${iconSvg}</span>
      <span>${escapeHtml(title)}</span>
    </div>
    <button type="button" class="nhub-btn nhub-btn--xs nhub-btn--ghost" data-nhub-modal-close aria-label="${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.CloseAria", "Close dialog"))}">
      <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></span>
    </button>
  `;

  const body = document.createElement("div");
  body.className = "nhub-modal-body";

  const foot = document.createElement("div");
  foot.className = "nhub-modal-foot";

  modal.append(head, body, foot);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const onBackdropClick = (event) => {
    if (event.target === backdrop) {
      close();
    }
  };

  const close = () => {
    document.removeEventListener("keydown", onKeyDown);
    backdrop.removeEventListener("click", onBackdropClick);
    backdrop.remove();
    if (activeModalCleanup === close) {
      activeModalCleanup = null;
    }
  };

  activeModalCleanup = close;
  document.addEventListener("keydown", onKeyDown);
  backdrop.addEventListener("click", onBackdropClick);
  head.querySelector("[data-nhub-modal-close]")?.addEventListener("click", close);

  bodyBuilder(body, close);
  footerBuilder(foot, close);

  return { close, backdrop, modal, body, foot };
}

function summarizeExportedProfile(raw) {
  let obj = null;
  let jsonText = "";
  if (typeof raw === "string") {
    jsonText = raw;
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = null;
    }
  } else if (raw && typeof raw === "object") {
    obj = raw;
    jsonText = JSON.stringify(raw, null, 2);
  } else {
    jsonText = "{}";
  }

  let moduleCount = 0;
  let settingCount = 0;
  if (obj && typeof obj === "object") {
    const modulesMap = obj.modules ?? obj.settings ?? null;
    if (modulesMap && typeof modulesMap === "object" && !Array.isArray(modulesMap)) {
      const keys = Object.keys(modulesMap);
      moduleCount = keys.length;
      for (const modId of keys) {
        const entry = modulesMap[modId];
        if (entry && typeof entry === "object") {
          const settingsObj = entry.settings && typeof entry.settings === "object" ? entry.settings : entry;
          settingCount += Object.keys(settingsObj).length;
        }
      }
    } else if (Array.isArray(obj.entries)) {
      settingCount = obj.entries.length;
      moduleCount = new Set(obj.entries.map((e) => e.moduleId)).size;
    }
  }

  return {
    jsonText,
    schemaVersion: obj?.schemaVersion ?? obj?.version ?? 1,
    exportedAt: obj?.exportedAt ?? obj?.createdAt ?? new Date().toISOString(),
    moduleCount,
    settingCount
  };
}

function normalizeDiffPreview(preview) {
  if (!preview || typeof preview !== "object") {
    return {
      ok: false,
      error: hubLocalize("NYAHR_HUB.ProfileDialog.ParseFailed", "Failed to parse profile diff result."),
      rows: [],
      changedCount: 0,
      unchangedCount: 0,
      skippedCount: 0
    };
  }
  if (preview.ok === false || preview.valid === false) {
    const errMsg =
      preview.error ||
      (Array.isArray(preview.errors)
        ? preview.errors.join("; ")
        : hubLocalize("NYAHR_HUB.ProfileDialog.InvalidFormat", "Invalid configuration profile format."));
    return {
      ok: false,
      error: errMsg,
      rows: [],
      changedCount: 0,
      unchangedCount: 0,
      skippedCount: 0
    };
  }

  const rows = [];
  const pushItem = (item, defaultStatus) => {
    if (!item || typeof item !== "object") return;
    let status = item.status ?? (item.changed === false ? "unchanged" : defaultStatus);
    if (item.reason === "module-not-installed") status = "missing-module";
    if (item.reason === "sensitive-key") status = "sensitive";
    rows.push({
      moduleId: item.moduleId ?? item.namespace ?? "unknown",
      key: item.key ?? "",
      scope: item.scope ?? "world",
      currentValue: item.currentValue ?? item.oldValue ?? item.before ?? item.value,
      nextValue: item.nextValue ?? item.newValue ?? item.targetValue ?? item.after ?? item.value,
      status,
      reason: item.reason ?? ""
    });
  };

  if (Array.isArray(preview.changes)) {
    for (const item of preview.changes) pushItem(item, "changed");
  } else if (Array.isArray(preview.diffs)) {
    for (const item of preview.diffs) pushItem(item, "changed");
  } else if (Array.isArray(preview.entries)) {
    for (const item of preview.entries) pushItem(item, "changed");
  } else if (Array.isArray(preview.items)) {
    for (const item of preview.items) pushItem(item, "changed");
  }

  if (Array.isArray(preview.updated)) {
    for (const item of preview.updated) pushItem(item, "changed");
  }
  if (Array.isArray(preview.added)) {
    for (const item of preview.added) pushItem(item, "added");
  }

  const seenSkippedKeys = new Set(rows.map((r) => `${r.moduleId}.${r.key}`));
  if (Array.isArray(preview.skipped)) {
    for (const item of preview.skipped) {
      const k = `${item?.moduleId ?? ""}.${item?.key ?? ""}`;
      if (!seenSkippedKeys.has(k)) {
        seenSkippedKeys.add(k);
        pushItem(item, "skipped");
      }
    }
  }
  if (Array.isArray(preview.unchanged)) {
    for (const item of preview.unchanged) {
      const k = `${item?.moduleId ?? ""}.${item?.key ?? ""}`;
      if (!seenSkippedKeys.has(k)) {
        seenSkippedKeys.add(k);
        pushItem(item, "unchanged");
      }
    }
  }

  const changedCount =
    preview.summary?.changeCount ??
    preview.summary?.changed ??
    preview.changedCount ??
    rows.filter((r) => r.status === "changed" || r.status === "added" || r.status === "update").length;
  const unchangedCount =
    preview.summary?.unchangedCount ??
    preview.summary?.unchanged ??
    preview.unchangedCount ??
    rows.filter((r) => r.status === "unchanged").length;
  const skippedCount =
    preview.summary?.skippedCount ??
    preview.summary?.skipped ??
    preview.skippedCount ??
    rows.filter((r) => r.status === "skipped" || r.status === "missing-module" || r.status === "sensitive").length;

  const derivedMissing = Array.from(
    new Set(rows.filter((r) => r.status === "missing-module").map((r) => r.moduleId))
  );
  const missingModules = Array.isArray(preview.missingModules) && preview.missingModules.length > 0
    ? preview.missingModules
    : derivedMissing;

  return {
    ok: true,
    error: "",
    rows,
    changedCount,
    unchangedCount,
    skippedCount,
    missingModules
  };
}

/**
 * Open the Ecosystem Profile Export dialog.
 * @param {object} controller
 */
export function openProfileExportDialog(controller) {
  const rawExport = typeof controller?.exportProfile === "function" ? controller.exportProfile() : {};
  const info = summarizeExportedProfile(rawExport);

  return mountModal({
    title: hubLocalize("NYAHR_HUB.ProfileDialog.ExportTitle", "Export NYAHR Ecosystem Profile"),
    iconSvg: `<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    bodyBuilder(body) {
      body.innerHTML = `
        <div class="nhub-kpi-strip">
          <span class="nhub-kpi-pill nhub-kpi-pill--accent">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.SchemaPill", "Schema"))} <strong>v${escapeHtml(info.schemaVersion)}</strong></span>
          <span class="nhub-kpi-pill nhub-kpi-pill--emerald">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ModulesPill", "Modules"))} <strong>${info.moduleCount}</strong></span>
          <span class="nhub-kpi-pill">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.SettingsPill", "Settings"))} <strong>${info.settingCount}</strong></span>
          <span class="nhub-kpi-pill">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.SanitizedPill", "Sensitive keys redacted"))}</span>
        </div>
        <div style="font-size:12px;color:var(--nhub-ink-secondary);">
          ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ExportDescription", "Save this JSON file to restore all NYAHR module settings in another world or backup using \"Import & Preview Diff\"."))}
        </div>
        <textarea class="nhub-textarea" rows="16" readonly data-nhub-export-text></textarea>
      `;
      const ta = body.querySelector("[data-nhub-export-text]");
      if (ta) ta.value = info.jsonText;
    },
    footerBuilder(foot, close) {
      foot.innerHTML = `
        <button type="button" class="nhub-btn" data-nhub-copy-export>
          <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
          ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.CopyJson", "Copy JSON"))}
        </button>
        <button type="button" class="nhub-btn nhub-btn--primary" data-nhub-download-export>
          <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span>
          ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.DownloadButton", "Download nyahr-ecosystem-profile.json"))}
        </button>
        <button type="button" class="nhub-btn nhub-btn--ghost" data-nhub-close-btn>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.Close", "Close"))}</button>
      `;

      foot.querySelector("[data-nhub-copy-export]")?.addEventListener("click", async (event) => {
        const btn = event.currentTarget;
        const ok = await copyTextToClipboard(info.jsonText);
        if (ok) {
          notify(controller, "info", hubLocalize("NYAHR_HUB.ProfileDialog.CopySuccessNotice", "Copied ecosystem profile JSON to clipboard."));
          btn.textContent = hubLocalize("NYAHR_HUB.ProfileDialog.CopiedToClipboard", "Copied to Clipboard");
        } else {
          notify(controller, "warn", hubLocalize("NYAHR_HUB.ProfileDialog.CopyFailedNotice", "Clipboard write failed. Please select and copy the text manually."));
        }
      });

      foot.querySelector("[data-nhub-download-export]")?.addEventListener("click", () => {
        const ok = triggerJsonDownload("nyahr-ecosystem-profile.json", info.jsonText);
        if (ok) {
          notify(controller, "info", hubLocalize("NYAHR_HUB.ProfileDialog.DownloadStartedNotice", "Started downloading nyahr-ecosystem-profile.json."));
        }
      });

      foot.querySelector("[data-nhub-close-btn]")?.addEventListener("click", close);
    }
  });
}

/**
 * Open the Ecosystem Profile Import dialog with file upload / paste + dry-run diff preview.
 * @param {object} controller
 * @param {Function} [onApplied]
 */
export function openProfileImportDialog(controller, onApplied) {
  let latestJson = "";
  let latestPreview = null;
  let includeWorld = typeof controller?.isGM === "function" ? Boolean(controller.isGM()) : true;
  let includeClient = true;

  return mountModal({
    title: hubLocalize("NYAHR_HUB.ProfileDialog.ImportTitle", "Import NYAHR Ecosystem Profile"),
    iconSvg: `<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
    bodyBuilder(body) {
      const isGM = typeof controller?.isGM === "function" ? Boolean(controller.isGM()) : true;
      const worldSwitchTitle = isGM
        ? hubLocalize("NYAHR_HUB.ProfileDialog.WorldSwitchTitleGm", "Apply world-scoped settings")
        : hubLocalize("NYAHR_HUB.ProfileDialog.WorldSwitchTitleNonGm", "Only GM users can apply world-scoped settings");
      body.innerHTML = `
        <div class="nhub-toolbar">
          <div class="nhub-toolbar-group">
            <label class="nhub-btn nhub-btn--sm" style="cursor:pointer;">
              <span class="nhub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
              ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.SelectLocalFile", "Choose Local JSON File"))}
              <input type="file" accept=".json,application/json" style="display:none;" data-nhub-import-file />
            </label>
            <button type="button" class="nhub-btn nhub-btn--sm nhub-btn--primary" data-nhub-run-diff>
              ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.PreviewDiff", "Parse & Preview Diff"))}
            </button>
          </div>
          <div class="nhub-toolbar-group">
            <label class="nhub-switch" title="${escapeHtml(worldSwitchTitle)}">
              <input type="checkbox" data-nhub-scope-world ${includeWorld ? "checked" : ""} ${isGM ? "" : "disabled"} />
              <span class="nhub-switch-track"></span>
              <span>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.WorldScopeLabel", "World Settings (World)"))}</span>
            </label>
            <label class="nhub-switch">
              <input type="checkbox" data-nhub-scope-client ${includeClient ? "checked" : ""} />
              <span class="nhub-switch-track"></span>
              <span>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ClientScopeLabel", "Client Settings (Client)"))}</span>
            </label>
          </div>
        </div>
        <textarea class="nhub-textarea" rows="8" placeholder="${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ImportPlaceholder", "Paste nyahr-ecosystem-profile.json content here, or choose a JSON file above..."))}" data-nhub-import-text></textarea>
        <div data-nhub-diff-host>
          <div class="nhub-empty" style="padding:16px;">
            <div>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ImportEmptyHint", "Paste or upload a profile JSON, then click \"Parse & Preview Diff\" to inspect pending setting changes."))}</div>
          </div>
        </div>
      `;
    },
    footerBuilder(foot, close) {
      foot.innerHTML = `
        <button type="button" class="nhub-btn nhub-btn--ghost" data-nhub-close-btn>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.Cancel", "Cancel"))}</button>
        <button type="button" class="nhub-btn nhub-btn--emerald" data-nhub-confirm-apply disabled>
          ${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ConfirmApplyDiff", "Confirm & Apply Diff"))}
        </button>
      `;

      const modal = foot.closest(".nyahr-hub-modal");
      const textEl = modal?.querySelector("[data-nhub-import-text]");
      const fileEl = modal?.querySelector("[data-nhub-import-file]");
      const diffBtn = modal?.querySelector("[data-nhub-run-diff]");
      const diffHost = modal?.querySelector("[data-nhub-diff-host]");
      const applyBtn = modal?.querySelector("[data-nhub-confirm-apply]");
      const worldToggle = modal?.querySelector("[data-nhub-scope-world]");
      const clientToggle = modal?.querySelector("[data-nhub-scope-client]");

      const renderDiff = async () => {
        latestJson = String(textEl?.value ?? "").trim();
        if (!latestJson) {
          latestPreview = null;
          if (applyBtn) applyBtn.disabled = true;
          if (diffHost) {
            diffHost.innerHTML = `<div class="nhub-banner nhub-banner--warn">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.EmptyJsonWarn", "Please paste JSON text or upload a profile file first."))}</div>`;
          }
          return;
        }

        let rawPreview;
        try {
          if (typeof controller?.previewImportProfile === "function") {
            rawPreview = await controller.previewImportProfile(latestJson);
          } else if (typeof controller?.importProfile === "function") {
            rawPreview = await controller.importProfile(latestJson, { dryRun: true });
          } else {
            rawPreview = {
              ok: false,
              error: hubLocalize("NYAHR_HUB.ProfileDialog.PreviewUnavailable", "Current controller does not provide profile diff preview.")
            };
          }
        } catch (err) {
          rawPreview = { ok: false, error: err?.message ?? String(err) };
        }

        const norm = normalizeDiffPreview(rawPreview);
        latestPreview = norm;

        if (!diffHost) return;
        if (!norm.ok) {
          if (applyBtn) applyBtn.disabled = true;
          diffHost.innerHTML = `<div class="nhub-conflict-card nhub-conflict-card--error">
            <div class="nhub-conflict-title">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ValidationFailedTitle", "Profile Validation Failed"))}</div>
            <div>${escapeHtml(norm.error)}</div>
          </div>`;
          return;
        }

        const filteredRows = norm.rows.filter((row) => {
          if (row.scope === "world" && !includeWorld) return false;
          if (row.scope === "client" && !includeClient) return false;
          return true;
        });

        const applicableCount = filteredRows.filter(
          (r) => r.status === "changed" || r.status === "added" || r.status === "update"
        ).length;

        if (applyBtn) {
          applyBtn.disabled = applicableCount === 0;
          applyBtn.textContent = applicableCount > 0
            ? hubFormat("NYAHR_HUB.ProfileDialog.ConfirmApplyCount", { count: applicableCount }, "Apply {count} Change(s)")
            : hubLocalize("NYAHR_HUB.ProfileDialog.NoApplicableChanges", "No Changes to Apply");
        }

        const missingHtml = norm.missingModules.length > 0
          ? `<div class="nhub-banner nhub-banner--warn">
              <span>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.MissingModulesWarn", "The following profile modules are not installed in this world and will be skipped:"))}</span>
              <span class="nhub-mono">${escapeHtml(norm.missingModules.join(", "))}</span>
            </div>`
          : "";

        const displayRows = filteredRows.filter((r) => r.status !== "unchanged");
        const tableRowsHtml = displayRows.length > 0
          ? displayRows
              .map((row) => {
                const badgeClass =
                  row.status === "changed" || row.status === "added" || row.status === "update"
                    ? "nhub-badge--brass"
                    : row.status === "skipped" || row.status === "missing-module"
                      ? "nhub-badge--muted"
                      : "nhub-badge--info";
                const statusText =
                  row.status === "changed" || row.status === "update"
                    ? hubLocalize("NYAHR_HUB.ProfileDialog.StatusChanged", "Update")
                    : row.status === "added"
                      ? hubLocalize("NYAHR_HUB.ProfileDialog.StatusAdded", "Write")
                      : row.status === "skipped"
                        ? hubLocalize("NYAHR_HUB.ProfileDialog.StatusSkipped", "Skipped")
                        : row.status === "missing-module"
                          ? hubLocalize("NYAHR_HUB.ProfileDialog.StatusMissingModule", "Not Installed")
                          : row.status;
                return `
                  <tr>
                    <td class="nhub-mono">${escapeHtml(row.moduleId)}</td>
                    <td class="nhub-mono">${escapeHtml(row.key)}</td>
                    <td><span class="nhub-badge">${escapeHtml(row.scope)}</span></td>
                    <td class="nhub-mono nhub-diff-old">${escapeHtml(formatPreviewValue(row.currentValue))}</td>
                    <td class="nhub-mono nhub-diff-new">${escapeHtml(formatPreviewValue(row.nextValue))}</td>
                    <td><span class="nhub-badge ${badgeClass}">${escapeHtml(statusText)}</span></td>
                  </tr>
                `;
              })
              .join("")
          : `<tr><td colspan="6" style="text-align:center;color:var(--nhub-ink-muted);padding:14px;">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.AllMatchedInScope", "All settings within the selected scope already match this world."))}</td></tr>`;

        diffHost.innerHTML = `
          <div class="nhub-kpi-strip" style="margin-bottom:8px;">
            <span class="nhub-kpi-pill nhub-kpi-pill--brass">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.KpiWillChange", "Will Change"))} <strong>${applicableCount}</strong></span>
            <span class="nhub-kpi-pill nhub-kpi-pill--emerald">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.KpiUnchanged", "Unchanged"))} <strong>${norm.unchangedCount}</strong></span>
            <span class="nhub-kpi-pill">${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.KpiSkippedMissing", "Skipped / Missing"))} <strong>${norm.skippedCount}</strong></span>
          </div>
          ${missingHtml}
          <div class="nhub-table-wrap" style="max-height:240px;overflow-y:auto;">
            <table class="nhub-table">
              <thead>
                <tr>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColModuleId", "Module ID"))}</th>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColSettingKey", "Setting Key"))}</th>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColScope", "Scope"))}</th>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColCurrentValue", "Current"))}</th>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColTargetValue", "Target"))}</th>
                  <th>${escapeHtml(hubLocalize("NYAHR_HUB.ProfileDialog.ColStatus", "Status"))}</th>
                </tr>
              </thead>
              <tbody>${tableRowsHtml}</tbody>
            </table>
          </div>
        `;
      };

      diffBtn?.addEventListener("click", renderDiff);

      fileEl?.addEventListener("change", async (event) => {
        const file = event.target?.files?.[0];
        if (!file) return;
        try {
          const content = await file.text();
          if (textEl) textEl.value = content;
          await renderDiff();
        } catch (err) {
          notify(
            controller,
            "error",
            hubFormat("NYAHR_HUB.ProfileDialog.ReadFileFailed", { error: err?.message ?? err }, "Failed to read profile file: {error}")
          );
        }
      });

      worldToggle?.addEventListener("change", () => {
        includeWorld = Boolean(worldToggle.checked);
        if (latestPreview) renderDiff();
      });

      clientToggle?.addEventListener("change", () => {
        includeClient = Boolean(clientToggle.checked);
        if (latestPreview) renderDiff();
      });

      applyBtn?.addEventListener("click", async () => {
        if (!latestJson || !latestPreview?.ok) return;
        applyBtn.disabled = true;
        applyBtn.textContent = hubLocalize("NYAHR_HUB.ProfileDialog.Applying", "Applying...");
        try {
          const scopes = [];
          if (includeWorld) scopes.push("world");
          if (includeClient) scopes.push("client");
          const result = await controller.importProfile(latestJson, {
            dryRun: false,
            includeWorld,
            includeClient,
            scopes
          });
          const count = result?.appliedCount ?? result?.changedCount ?? result?.applied?.length ?? 0;
          notify(
            controller,
            "info",
            hubFormat("NYAHR_HUB.ProfileDialog.AppliedNotice", { count }, "Ecosystem profile applied ({count} setting(s) updated).")
          );
          if (typeof onApplied === "function") {
            await onApplied(result);
          }
          close();
        } catch (err) {
          notify(
            controller,
            "error",
            hubFormat("NYAHR_HUB.ProfileDialog.ApplyFailedNotice", { error: err?.message ?? err }, "Failed to apply ecosystem profile: {error}")
          );
          applyBtn.disabled = false;
          applyBtn.textContent = hubLocalize("NYAHR_HUB.ProfileDialog.ConfirmApplyDiff", "Confirm & Apply Diff");
        }
      });

      foot.querySelector("[data-nhub-close-btn]")?.addEventListener("click", close);
    }
  });
}
