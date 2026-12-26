/**
 * NYAHR Hub — Shared Zero-Dependency Grouped-Tab ApplicationV2 Settings Panel
 *
 * Reusable base & helper exported on `game.modules.get("nyahr-hub").api`:
 *   - createSettingsPanelClass(spec)
 *   - openGroupedSettingsPanel(spec, options)
 *   - getGroupedSettingsPanelInstance(panelId)
 *   - renderGroupedSettingsDOM(containerEl, spec, options)
 *   - resetSettingsGroupToDefaults(spec, groupId, options)
 *   - resetAllSettingsToDefaults(spec, options)
 *   - isSettingValueDifferent(defaultVal, currentVal)
 *
 * Design guarantees:
 *   - Pure DOM, zero third-party dependencies, zero idle timers/loops.
 *   - Reads/writes native `game.settings` directly without altering setting keys.
 *   - Adapts cleanly to all 6 `--nyahr-theme-*` dark themes and Light Theme.
 *   - Respects GM-only permissions on `scope: "world"` settings.
 */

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

const PANEL_APP_CLASS = "nyahr-gsp-app";
const ACTIVE_PANELS = new Map();
const HOST_BINDINGS = new WeakMap();

function getGame(spec) {
  return spec?.gameRef || globalThis.game;
}

function getHooks(spec) {
  return spec?.hooksRef || globalThis.Hooks;
}

function getI18n(spec) {
  return spec?.i18n || getGame(spec)?.i18n || null;
}

function localizeText(spec, keyOrText, fallback = "", data = null) {
  const raw = keyOrText === undefined || keyOrText === null ? "" : String(keyOrText);
  if (!raw) return String(fallback || "");
  const i18n = getI18n(spec);
  if (i18n) {
    try {
      if (data && typeof i18n.format === "function") {
        const hasKey = typeof i18n.has === "function" ? i18n.has(raw) : true;
        if (hasKey) {
          const formatted = i18n.format(raw, data);
          if (formatted && formatted !== raw) return formatted;
        }
      } else if (typeof i18n.localize === "function") {
        const localized = i18n.localize(raw);
        if (localized && localized !== raw) return localized;
      }
    } catch {
      /* fallback to raw or explicit fallback */
    }
  }
  let out = fallback || raw;
  if (data && typeof data === "object") {
    for (const [k, v] of Object.entries(data)) {
      out = out.replaceAll(`{${k}}`, String(v ?? ""));
    }
  }
  return out;
}

function getRegisteredConfig(gameRef, moduleId, key) {
  const map = gameRef?.settings?.settings;
  if (!map || !moduleId || !key) return null;
  const fullKey = `${moduleId}.${key}`;
  if (typeof map.get === "function") return map.get(fullKey) || null;
  return map[fullKey] || null;
}

function isUserGM(gameRef) {
  return Boolean(gameRef?.user?.isGM);
}

function resolveSettingScope(item, config) {
  if (config?.scope === "world" || item?.scope === "world") return "world";
  if (!config?.scope) return "world";
  return config.scope;
}

function getSwitchStateLabel(spec, checked) {
  return checked
    ? localizeText(spec, "NYAHR_HUB.SettingsPanel.StateOn", "ON")
    : localizeText(spec, "NYAHR_HUB.SettingsPanel.StateOff", "OFF");
}

function stableSerialize(value, seen = new WeakSet()) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  const t = typeof value;
  if (t === "number") {
    if (Number.isNaN(value)) return "NaN";
    if (Object.is(value, -0)) return "0";
    return JSON.stringify(value);
  }
  if (t === "boolean" || t === "string") return JSON.stringify(value);
  if (t === "bigint") return `"bigint:${value.toString()}"`;
  if (t !== "object") return JSON.stringify(String(value));
  if (seen.has(value)) return '"[Circular]"';
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => stableSerialize(item, seen)).join(",")}]`;
    }
    if (value instanceof Date) {
      return `"date:${Number.isNaN(value.getTime()) ? "Invalid" : value.toISOString()}"`;
    }
    if (value instanceof RegExp) {
      return `"regexp:${value.toString()}"`;
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(value[k], seen)}`).join(",")}}`;
  } finally {
    seen.delete(value);
  }
}

function resolvePanelId(spec) {
  const explicit = String(spec?.id || "").trim();
  if (explicit) return explicit;
  const modId = String(spec?.moduleId || "nyahr").trim();
  return `${modId}-grouped-settings`;
}

function normalizeSections(tab) {
  if (!tab || typeof tab !== "object") return [];
  if (Array.isArray(tab.sections) && tab.sections.length > 0) {
    return tab.sections.map((sec, idx) => ({
      id: String(sec?.id || `${tab.id}-sec-${idx}`),
      title: sec?.title || "",
      description: sec?.description || "",
      columns: sec?.columns === 2 ? 2 : sec?.columns === 1 ? 1 : null,
      items: Array.isArray(sec?.items) ? sec.items : [],
      renderExtra: typeof sec?.renderExtra === "function" ? sec.renderExtra : null
    }));
  }
  return [
    {
      id: `${tab.id}-default`,
      title: "",
      description: "",
      columns: null,
      items: Array.isArray(tab.items) ? tab.items : [],
      renderExtra: null
    }
  ];
}

function getTabSettingItems(tab) {
  const out = [];
  for (const sec of normalizeSections(tab)) {
    for (const item of sec.items) {
      if (item?.key && item.type !== "custom") {
        out.push(item);
      }
    }
  }
  return out;
}

/**
 * Determine whether a setting value differs meaningfully from its default.
 */
export function isSettingValueDifferent(defaultVal, currentVal) {
  if (typeof defaultVal === "boolean") return Boolean(currentVal) !== defaultVal;
  if (typeof defaultVal === "number") {
    const num = Number(currentVal);
    return Number.isFinite(num) ? Math.abs(num - defaultVal) > 1e-6 : true;
  }
  if (
    (defaultVal !== null && typeof defaultVal === "object") ||
    (currentVal !== null && typeof currentVal === "object")
  ) {
    return stableSerialize(defaultVal) !== stableSerialize(currentVal);
  }
  return String(currentVal ?? "") !== String(defaultVal ?? "");
}

function inferControlType(item, config, currentValue) {
  if (item?.type === "custom" || typeof item?.render === "function") return "custom";
  if (item?.type === "boolean" || item?.type === "select" || item?.type === "range" || item?.type === "number" || item?.type === "text") {
    return item.type;
  }
  const choices = item?.choices || config?.choices;
  if (choices && typeof choices === "object" && Object.keys(choices).length > 0) {
    return "select";
  }
  if (config?.type === Boolean || config?.type === "boolean" || typeof currentValue === "boolean") {
    return "boolean";
  }
  if (config?.type === Number || config?.type === "number" || typeof currentValue === "number") {
    const range = item?.range || config?.range;
    if (range && typeof range.min === "number" && typeof range.max === "number") {
      return "range";
    }
    return "number";
  }
  return "text";
}

function coerceValueForSetting(item, config, rawValue) {
  const choices = item?.choices || config?.choices;
  if (choices && typeof choices === "object") {
    const strVal = String(rawValue ?? "");
    if (Object.prototype.hasOwnProperty.call(choices, rawValue)) return rawValue;
    if (Object.prototype.hasOwnProperty.call(choices, strVal)) return strVal;
    const numVal = Number(rawValue);
    if (Number.isFinite(numVal) && Object.prototype.hasOwnProperty.call(choices, numVal)) return numVal;
    return strVal;
  }

  const targetType = item?.type || config?.type;
  if (targetType === Boolean || targetType === "boolean") {
    if (typeof rawValue === "string") {
      const lowered = rawValue.trim().toLowerCase();
      if (lowered === "false" || lowered === "0" || lowered === "") return false;
      if (lowered === "true" || lowered === "1") return true;
    }
    return Boolean(rawValue);
  }

  if (targetType === Number || targetType === "number" || targetType === "range") {
    const parsed = Number(rawValue);
    let num = Number.isFinite(parsed)
      ? parsed
      : typeof (item?.default ?? config?.default) === "number"
        ? (item?.default ?? config?.default)
        : 0;
    const range = item?.range || config?.range;
    if (range && typeof range === "object") {
      if (typeof range.min === "number") num = Math.max(range.min, num);
      if (typeof range.max === "number") num = Math.min(range.max, num);
      if (typeof range.step === "number" && range.step > 0) {
        const base = typeof range.min === "number" ? range.min : 0;
        const steps = Math.round((num - base) / range.step);
        num = Number((base + steps * range.step).toFixed(6));
        if (typeof range.min === "number") num = Math.max(range.min, num);
        if (typeof range.max === "number") num = Math.min(range.max, num);
      }
    }
    return num;
  }

  return rawValue === undefined || rawValue === null ? "" : String(rawValue);
}

function readNativeSetting(gameRef, moduleId, key, fallback) {
  if (typeof gameRef?.settings?.get === "function") {
    try {
      const val = gameRef.settings.get(moduleId, key);
      if (val !== undefined) return val;
    } catch {
      /* fallback below */
    }
  }
  return fallback;
}

async function writeNativeSetting(spec, item, rawValue) {
  const gameRef = getGame(spec);
  const moduleId = String(spec?.moduleId || "").trim();
  const key = String(item?.key || "").trim();
  if (!moduleId || !key) {
    return { ok: false, key, reason: "invalid-setting-key" };
  }
  const config = getRegisteredConfig(gameRef, moduleId, key);
  const scope = resolveSettingScope(item, config);
  if (scope === "world" && !isUserGM(gameRef)) {
    return { ok: false, key, reason: "gm-required" };
  }
  if (typeof gameRef?.settings?.set !== "function") {
    return { ok: false, key, reason: "settings-unavailable" };
  }
  const coerced = coerceValueForSetting(item, config, rawValue);
  try {
    await gameRef.settings.set(moduleId, key, coerced);
    spec?.onSettingChanged?.(key, coerced);
    return { ok: true, key, value: coerced, scope };
  } catch (err) {
    return {
      ok: false,
      key,
      reason: err instanceof Error ? err.message : String(err)
    };
  }
}

function resolveItemMetadata(spec, item) {
  const gameRef = getGame(spec);
  const moduleId = String(spec?.moduleId || "").trim();
  const config = getRegisteredConfig(gameRef, moduleId, item.key);
  const scope = resolveSettingScope(item, config);
  const defaultValue = item.default !== undefined ? item.default : config?.default;
  const currentValue = readNativeSetting(gameRef, moduleId, item.key, defaultValue);
  const controlType = inferControlType(item, config, currentValue);
  const label = localizeText(spec, item.label || config?.name || item.key, item.key);
  const hint = localizeText(spec, item.hint || config?.hint || "", "");
  const choicesRaw = item.choices || config?.choices || null;
  const choices = choicesRaw && typeof choicesRaw === "object"
    ? Object.fromEntries(
        Object.entries(choicesRaw).map(([val, lbl]) => [val, localizeText(spec, lbl, val)])
      )
    : null;
  const range = item.range || config?.range || null;
  const locked = Boolean(item.disabled) || (scope === "world" && !isUserGM(gameRef));
  return {
    config,
    scope,
    defaultValue,
    currentValue,
    controlType,
    label,
    hint,
    choices,
    range,
    locked
  };
}

function formatRangeReadout(item, value) {
  if (typeof item.formatValue === "function") {
    return String(item.formatValue(value));
  }
  const unit = item.unit ? String(item.unit) : "";
  if (unit === "%") {
    const num = Number(value);
    if (Number.isFinite(num) && Math.abs(num) <= 1 && (item.range?.max ?? 1) <= 1) {
      return `${Math.round(num * 100)}%`;
    }
    return `${num}%`;
  }
  return unit ? `${value} ${unit}` : String(value);
}

/**
 * Reset all writable settings within a single tab/group back to their defaults.
 */
export async function resetSettingsGroupToDefaults(spec, groupId, options = {}) {
  const gameRef = options.gameRef || getGame(spec);
  const effectiveSpec = gameRef === spec?.gameRef ? spec : { ...spec, gameRef };
  const tabs = Array.isArray(spec?.tabs) ? spec.tabs : [];
  const tab = tabs.find((t) => t.id === groupId);
  if (!tab) {
    return { ok: false, groupId, resetCount: 0, skippedCount: 0, failed: [], reason: "group-not-found" };
  }

  let resetCount = 0;
  let skippedCount = 0;
  const failed = [];
  const items = getTabSettingItems(tab);

  for (const item of items) {
    const meta = resolveItemMetadata(effectiveSpec, item);
    if (meta.locked || meta.defaultValue === undefined) {
      skippedCount += 1;
      continue;
    }
    if (!isSettingValueDifferent(meta.defaultValue, meta.currentValue)) {
      skippedCount += 1;
      continue;
    }
    const res = await writeNativeSetting(effectiveSpec, item, meta.defaultValue);
    if (res.ok) {
      resetCount += 1;
    } else {
      failed.push(res);
    }
  }

  return { ok: failed.length === 0, groupId, resetCount, skippedCount, failed };
}

/**
 * Reset all writable settings across all tabs/groups back to their defaults.
 */
export async function resetAllSettingsToDefaults(spec, options = {}) {
  const gameRef = options.gameRef || getGame(spec);
  const effectiveSpec = gameRef === spec?.gameRef ? spec : { ...spec, gameRef };
  const tabs = Array.isArray(spec?.tabs) ? spec.tabs : [];
  let resetCount = 0;
  let skippedCount = 0;
  const failed = [];

  for (const tab of tabs) {
    const res = await resetSettingsGroupToDefaults(effectiveSpec, tab.id, options);
    resetCount += res.resetCount;
    skippedCount += res.skippedCount;
    failed.push(...res.failed);
  }

  return { ok: failed.length === 0, resetCount, skippedCount, failed };
}

function el(doc, tag, className = "", text = undefined) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function applyControlSyncInPlace(spec, binding, meta) {
  binding.row.classList.toggle("is-locked", meta.locked);
  binding.latestValue = meta.currentValue;
  if (binding.input) {
    binding.input.disabled = meta.locked;
  }
  if (binding.controlType === "boolean" && binding.input) {
    const checked = Boolean(meta.currentValue);
    binding.input.checked = checked;
    if (binding.stateTag) binding.stateTag.textContent = getSwitchStateLabel(spec, checked);
  } else if (binding.controlType === "select" && binding.input) {
    const strVal = String(meta.currentValue ?? "");
    binding.input.value = strVal;
    if (Array.isArray(binding.input.children)) {
      for (const opt of binding.input.children) {
        if (opt && "selected" in opt) {
          opt.selected = String(opt.value) === strVal;
        }
      }
    }
  } else if (binding.controlType === "range" && binding.input) {
    const nextVal = String(meta.currentValue ?? meta.range?.min ?? 0);
    binding.input.value = nextVal;
    if (binding.readout) binding.readout.textContent = formatRangeReadout(binding.item, nextVal);
  } else if (binding.controlType === "number" && binding.input) {
    binding.input.value = String(meta.currentValue ?? 0);
  } else if (binding.controlType === "text" && binding.input) {
    binding.input.value = String(meta.currentValue ?? "");
  } else if (binding.controlType === "custom" && typeof binding.item.onExternalChange === "function") {
    binding.item.onExternalChange(meta.currentValue, { spec, item: binding.item, meta });
  }
  if (binding.resetBtn && meta.defaultValue !== undefined) {
    const dirty = !meta.locked && isSettingValueDifferent(meta.defaultValue, meta.currentValue);
    binding.resetBtn.disabled = !dirty;
    binding.resetBtn.classList.toggle("is-modified", dirty);
  }
}

function syncSettingRowInPlace(containerEl, spec, settingKey) {
  const bindings = HOST_BINDINGS.get(containerEl);
  if (!bindings || !settingKey) return false;
  const binding = bindings.get(settingKey);
  if (!binding) return false;
  const meta = resolveItemMetadata(spec, binding.item);
  applyControlSyncInPlace(spec, binding, meta);
  return true;
}

function buildSettingRow(doc, spec, item, rerender, bindingMap, resetCtx = null) {
  const meta = resolveItemMetadata(spec, item);
  const row = el(doc, "div", `nyahr-gsp-row nyahr-gsp-row--${meta.controlType}`);
  row.dataset.settingKey = item.key;
  row.dataset.settingScope = meta.scope;
  if (meta.locked) row.classList.add("is-locked");
  if (item.span === 2) row.classList.add("nyahr-gsp-row--span-2");

  const binding = {
    row,
    item,
    controlType: meta.controlType,
    input: null,
    stateTag: null,
    readout: null,
    resetBtn: null,
    latestValue: meta.currentValue
  };

  const header = el(doc, "div", "nyahr-gsp-row__head");
  const labelWrap = el(doc, "div", "nyahr-gsp-row__label-wrap");
  const labelEl = el(doc, "label", "nyahr-gsp-row__label", meta.label);
  const inputId = `nyahr-gsp-${resolvePanelId(spec)}-${item.key}`;
  labelEl.setAttribute("for", inputId);
  labelWrap.appendChild(labelEl);

  if (meta.scope === "world") {
    const badge = el(
      doc,
      "span",
      "nyahr-gsp-badge nyahr-gsp-badge--world",
      localizeText(spec, "NYAHR_HUB.SettingsPanel.WorldBadge", "GM")
    );
    badge.title = localizeText(spec, "NYAHR_HUB.SettingsPanel.WorldBadgeHint", "World setting (GM only)");
    labelWrap.appendChild(badge);
  }

  header.appendChild(labelWrap);

  let resetBtn = null;
  if (meta.controlType !== "custom" && meta.defaultValue !== undefined) {
    resetBtn = el(doc, "button", "nyahr-gsp-row-reset");
    resetBtn.type = "button";
    resetBtn.dataset.action = "reset-row";
    resetBtn.dataset.settingKey = item.key;
    const resetTitle = localizeText(spec, "NYAHR_HUB.SettingsPanel.ResetItem", "Reset to default");
    resetBtn.title = resetTitle;
    resetBtn.setAttribute("aria-label", resetTitle);
    const icon = el(doc, "i", "fa-solid fa-rotate-left");
    icon.setAttribute("aria-hidden", "true");
    resetBtn.appendChild(icon);
    const dirty = !meta.locked && isSettingValueDifferent(meta.defaultValue, meta.currentValue);
    resetBtn.disabled = !dirty;
    resetBtn.classList.toggle("is-modified", dirty);
    resetBtn.addEventListener("click", async (ev) => {
      ev?.preventDefault?.();
      ev?.stopPropagation?.();
      if (meta.locked || resetBtn.disabled) return;
      if (resetCtx) {
        await resetCtx.run(resetBtn, async () => {
          const res = await writeNativeSetting(spec, item, meta.defaultValue);
          return { rerender: res.ok };
        });
        return;
      }
      resetBtn.disabled = true;
      let res = null;
      try {
        res = await writeNativeSetting(spec, item, meta.defaultValue);
      } finally {
        if (!meta.locked && meta.defaultValue !== undefined) {
          const latestMeta = resolveItemMetadata(spec, item);
          const dirty = !latestMeta.locked && isSettingValueDifferent(latestMeta.defaultValue, latestMeta.currentValue);
          resetBtn.disabled = !dirty;
          resetBtn.classList.toggle("is-modified", dirty);
        }
      }
      if (res?.ok) rerender();
    });
    if (resetCtx) resetCtx.registerRowButton(resetBtn, item);
    if (resetCtx?.isResetting()) resetBtn.disabled = true;
    binding.resetBtn = resetBtn;
    header.appendChild(resetBtn);
  }

  const syncDirty = (nextVal) => {
    binding.latestValue = nextVal;
    if (!resetBtn || meta.defaultValue === undefined || meta.locked) return;
    const dirty = isSettingValueDifferent(meta.defaultValue, nextVal);
    resetBtn.disabled = !dirty;
    resetBtn.classList.toggle("is-modified", dirty);
  };

  row.appendChild(header);

  if (meta.hint) {
    row.appendChild(el(doc, "p", "nyahr-gsp-row__hint", meta.hint));
  }

  const controlHost = el(doc, "div", "nyahr-gsp-row__control");

  if (meta.controlType === "custom") {
    if (typeof item.render === "function") {
      item.render(controlHost, {
        spec,
        item,
        meta,
        game: getGame(spec),
        rerender,
        writeSetting: (val) => writeNativeSetting(spec, item, val)
      });
    }
  } else if (meta.controlType === "boolean") {
    const sw = el(doc, "label", "nyahr-gsp-switch");
    const input = doc.createElement("input");
    input.type = "checkbox";
    input.id = inputId;
    input.name = item.key;
    input.checked = Boolean(meta.currentValue);
    input.disabled = meta.locked;
    const stateTag = el(doc, "span", "nyahr-gsp-switch__state", getSwitchStateLabel(spec, input.checked));
    const track = el(doc, "span", "nyahr-gsp-switch__track");
    track.setAttribute("aria-hidden", "true");
    binding.input = input;
    binding.stateTag = stateTag;
    input.addEventListener("change", async () => {
      const desired = Boolean(input.checked);
      stateTag.textContent = getSwitchStateLabel(spec, desired);
      const res = await writeNativeSetting(spec, item, desired);
      if (!res.ok) {
        input.checked = Boolean(binding.latestValue ?? meta.currentValue);
        stateTag.textContent = getSwitchStateLabel(spec, input.checked);
      } else {
        syncDirty(res.value);
      }
    });
    sw.appendChild(input);
    sw.appendChild(track);
    sw.appendChild(stateTag);
    controlHost.appendChild(sw);
  } else if (meta.controlType === "select") {
    const select = doc.createElement("select");
    select.id = inputId;
    select.name = item.key;
    select.className = "nyahr-gsp-select";
    select.disabled = meta.locked;
    for (const [val, lbl] of Object.entries(meta.choices || {})) {
      const opt = doc.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      opt.selected = String(meta.currentValue) === String(val);
      select.appendChild(opt);
    }
    binding.input = select;
    select.addEventListener("change", async () => {
      const res = await writeNativeSetting(spec, item, select.value);
      if (res.ok) {
        syncDirty(res.value);
      } else {
        const fallback = String(binding.latestValue ?? meta.currentValue ?? "");
        select.value = fallback;
        if (Array.isArray(select.children)) {
          for (const opt of select.children) {
            if (opt && "selected" in opt) opt.selected = String(opt.value) === fallback;
          }
        }
      }
    });
    controlHost.appendChild(select);
  } else if (meta.controlType === "range") {
    const wrap = el(doc, "div", "nyahr-gsp-range-wrap");
    const rangeInput = doc.createElement("input");
    rangeInput.type = "range";
    rangeInput.id = inputId;
    rangeInput.name = item.key;
    rangeInput.className = "nyahr-gsp-range";
    rangeInput.min = String(meta.range?.min ?? 0);
    rangeInput.max = String(meta.range?.max ?? 100);
    rangeInput.step = String(meta.range?.step ?? 1);
    rangeInput.value = String(meta.currentValue ?? meta.range?.min ?? 0);
    rangeInput.disabled = meta.locked;
    const readout = el(doc, "output", "nyahr-gsp-range-out", formatRangeReadout(item, rangeInput.value));
    readout.setAttribute("for", inputId);
    binding.input = rangeInput;
    binding.readout = readout;
    rangeInput.addEventListener("input", () => {
      readout.textContent = formatRangeReadout(item, rangeInput.value);
    });
    rangeInput.addEventListener("change", async () => {
      const res = await writeNativeSetting(spec, item, Number(rangeInput.value));
      if (res.ok) {
        rangeInput.value = String(res.value);
        readout.textContent = formatRangeReadout(item, res.value);
        syncDirty(res.value);
      } else {
        const fallback = String(binding.latestValue ?? meta.currentValue ?? meta.range?.min ?? 0);
        rangeInput.value = fallback;
        readout.textContent = formatRangeReadout(item, fallback);
      }
    });
    wrap.appendChild(rangeInput);
    wrap.appendChild(readout);
    controlHost.appendChild(wrap);
  } else if (meta.controlType === "number") {
    const numInput = doc.createElement("input");
    numInput.type = "number";
    numInput.id = inputId;
    numInput.name = item.key;
    numInput.className = "nyahr-gsp-input";
    if (typeof meta.range?.min === "number") numInput.min = String(meta.range.min);
    if (typeof meta.range?.max === "number") numInput.max = String(meta.range.max);
    if (typeof meta.range?.step === "number") numInput.step = String(meta.range.step);
    numInput.value = String(meta.currentValue ?? 0);
    numInput.disabled = meta.locked;
    binding.input = numInput;
    numInput.addEventListener("change", async () => {
      const res = await writeNativeSetting(spec, item, Number(numInput.value));
      if (res.ok) {
        numInput.value = String(res.value);
        syncDirty(res.value);
      } else {
        numInput.value = String(binding.latestValue ?? meta.currentValue ?? 0);
      }
    });
    controlHost.appendChild(numInput);
  } else {
    const textInput = doc.createElement("input");
    textInput.type = "text";
    textInput.id = inputId;
    textInput.name = item.key;
    textInput.className = "nyahr-gsp-input";
    textInput.value = String(meta.currentValue ?? "");
    textInput.disabled = meta.locked;
    if (item.placeholder) {
      textInput.placeholder = localizeText(spec, item.placeholder, item.placeholder);
    }
    binding.input = textInput;
    textInput.addEventListener("change", async () => {
      const res = await writeNativeSetting(spec, item, textInput.value.trim());
      if (res.ok) {
        textInput.value = String(res.value);
        syncDirty(res.value);
      } else {
        textInput.value = String(binding.latestValue ?? meta.currentValue ?? "");
      }
    });
    controlHost.appendChild(textInput);
  }

  if (bindingMap && item.key) {
    bindingMap.set(item.key, binding);
  }
  row.appendChild(controlHost);
  return row;
}

/**
 * Render the complete grouped-tab settings shell into `containerEl` (pure DOM).
 * Usable inside `ApplicationV2`, standalone preview pages, and Node unit tests.
 */
export function renderGroupedSettingsDOM(containerEl, spec, options = {}) {
  const doc = options.doc || containerEl?.ownerDocument || globalThis.document;
  if (!containerEl || !doc || !spec) return null;

  const tabs = Array.isArray(spec.tabs) ? spec.tabs.filter((t) => t && t.id) : [];
  if (tabs.length === 0) return null;

  const layout = spec.layout === "top" ? "top" : "sidebar";
  const defaultColumns = spec.columns === 2 ? 2 : 1;
  const state = options.state || {
    activeTab: options.activeTab || spec.initialTab || tabs[0].id
  };
  if (typeof state.isResetting !== "boolean") state.isResetting = false;
  if (!tabs.some((t) => t.id === state.activeTab)) {
    state.activeTab = tabs[0].id;
  }

  const rerender = () => renderGroupedSettingsDOM(containerEl, spec, { ...options, doc, state });
  const footerResetButtons = [];
  const rowResetEntries = [];
  const setAriaBusy = (btn, busy) => {
    if (!btn) return;
    if (busy) btn.setAttribute("aria-busy", "true");
    else if (typeof btn.removeAttribute === "function") btn.removeAttribute("aria-busy");
    else btn.setAttribute("aria-busy", "false");
  };
  const syncResetButtons = (busy) => {
    for (const btn of footerResetButtons) {
      btn.disabled = busy;
    }
    for (const entry of rowResetEntries) {
      if (busy) {
        entry.btn.disabled = true;
      } else {
        const latestMeta = resolveItemMetadata(spec, entry.item);
        const dirty = !latestMeta.locked && latestMeta.defaultValue !== undefined && isSettingValueDifferent(latestMeta.defaultValue, latestMeta.currentValue);
        entry.btn.disabled = !dirty;
        entry.btn.classList.toggle("is-modified", dirty);
      }
    }
  };
  const resetCtx = {
    isResetting: () => Boolean(state.isResetting),
    registerRowButton: (btn, item) => rowResetEntries.push({ btn, item }),
    run: async (activeBtn, task) => {
      if (state.isResetting) return null;
      const startTab = state.activeTab;
      state.isResetting = true;
      syncResetButtons(true);
      setAriaBusy(activeBtn, true);
      let outcome = null;
      try {
        outcome = await task();
      } finally {
        state.isResetting = false;
        setAriaBusy(activeBtn, false);
        syncResetButtons(false);
      }
      if (outcome?.rerender || state.activeTab !== startTab) {
        rerender();
      }
      return outcome;
    }
  };

  const shell = el(doc, "div", `nyahr-gsp-shell nyahr-gsp-shell--${layout}`);
  shell.dataset.moduleId = String(spec.moduleId || "");
  shell.dataset.layout = layout;
  shell.dataset.activeTab = state.activeTab;

  // Optional subtle header banner inside content (title + subtitle)
  if (spec.subtitle || spec.description) {
    const header = el(doc, "header", "nyahr-gsp-header");
    if (spec.title) {
      header.appendChild(el(doc, "div", "nyahr-gsp-header__title", localizeText(spec, spec.title, spec.title)));
    }
    const sub = localizeText(spec, spec.subtitle || spec.description, spec.subtitle || spec.description);
    if (sub) {
      header.appendChild(el(doc, "div", "nyahr-gsp-header__sub", sub));
    }
    shell.appendChild(header);
  }

  const main = el(doc, "div", "nyahr-gsp-main");

  // Navigation Tabs (left sidebar or top horizontal strip)
  const nav = el(doc, "nav", "nyahr-gsp-nav");
  nav.setAttribute("role", "tablist");
  for (const tab of tabs) {
    const isActive = tab.id === state.activeTab;
    const btn = el(doc, "button", `nyahr-gsp-tab${isActive ? " is-active" : ""}`);
    btn.type = "button";
    btn.dataset.tabId = tab.id;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
    if (tab.icon) {
      const icon = el(doc, "i", tab.icon);
      icon.setAttribute("aria-hidden", "true");
      btn.appendChild(icon);
    }
    btn.appendChild(el(doc, "span", "nyahr-gsp-tab__label", localizeText(spec, tab.label, tab.id)));
    btn.addEventListener("click", () => {
      if (state.activeTab === tab.id) return;
      state.activeTab = tab.id;
      options.onTabChange?.(tab.id);
      rerender();
    });
    nav.appendChild(btn);
  }

  const pane = el(doc, "div", "nyahr-gsp-pane");
  pane.setAttribute("role", "tabpanel");
  const activeTab = tabs.find((t) => t.id === state.activeTab) || tabs[0];

  if (activeTab.description) {
    pane.appendChild(
      el(doc, "p", "nyahr-gsp-tab-desc", localizeText(spec, activeTab.description, activeTab.description))
    );
  }

  const sections = normalizeSections(activeTab);
  const bindingMap = new Map();
  for (const sec of sections) {
    const secEl = el(doc, "section", "nyahr-gsp-section");
    secEl.dataset.sectionId = sec.id;
    if (sec.title) {
      secEl.appendChild(el(doc, "h3", "nyahr-gsp-section__title", localizeText(spec, sec.title, sec.title)));
    }
    if (sec.description) {
      secEl.appendChild(
        el(doc, "p", "nyahr-gsp-section__desc", localizeText(spec, sec.description, sec.description))
      );
    }
    const cols = sec.columns || (activeTab.columns === 2 ? 2 : activeTab.columns === 1 ? 1 : defaultColumns);
    if (sec.items.length > 0) {
      const grid = el(doc, "div", `nyahr-gsp-grid nyahr-gsp-grid--cols-${cols}`);
      for (const item of sec.items) {
        grid.appendChild(buildSettingRow(doc, spec, item, rerender, bindingMap, resetCtx));
      }
      secEl.appendChild(grid);
    }
    if (typeof sec.renderExtra === "function") {
      const extraHost = el(doc, "div", "nyahr-gsp-extra");
      sec.renderExtra(extraHost, { spec, tab: activeTab, section: sec, game: getGame(spec), rerender });
      secEl.appendChild(extraHost);
    }
    pane.appendChild(secEl);
  }

  if (typeof activeTab.renderExtra === "function") {
    const tabExtra = el(doc, "div", "nyahr-gsp-extra");
    activeTab.renderExtra(tabExtra, { spec, tab: activeTab, game: getGame(spec), rerender });
    pane.appendChild(tabExtra);
  }

  main.appendChild(nav);
  main.appendChild(pane);
  shell.appendChild(main);

  // Footer: live save hint + Reset Group + Reset All + Close
  const footer = el(doc, "footer", "nyahr-gsp-footer");
  const footerNote = el(
    doc,
    "span",
    "nyahr-gsp-footer__note",
    localizeText(spec, "NYAHR_HUB.SettingsPanel.AutoSaveNote", "Changes save immediately.")
  );
  const actions = el(doc, "div", "nyahr-gsp-footer__actions");

  const resetGroupBtn = el(
    doc,
    "button",
    "nyahr-gsp-btn nyahr-gsp-btn--ghost",
    localizeText(spec, "NYAHR_HUB.SettingsPanel.ResetGroup", "Reset Tab")
  );
  resetGroupBtn.type = "button";
  resetGroupBtn.dataset.action = "reset-group";
  resetGroupBtn.disabled = Boolean(state.isResetting);
  footerResetButtons.push(resetGroupBtn);
  resetGroupBtn.addEventListener("click", async () => {
    await resetCtx.run(resetGroupBtn, async () => {
      const res = await resetSettingsGroupToDefaults(spec, activeTab.id);
      return { res, rerender: res.resetCount > 0 };
    });
  });

  const resetAllBtn = el(
    doc,
    "button",
    "nyahr-gsp-btn nyahr-gsp-btn--ghost",
    localizeText(spec, "NYAHR_HUB.SettingsPanel.ResetAll", "Reset All")
  );
  resetAllBtn.type = "button";
  resetAllBtn.dataset.action = "reset-all";
  resetAllBtn.disabled = Boolean(state.isResetting);
  footerResetButtons.push(resetAllBtn);
  resetAllBtn.addEventListener("click", async () => {
    await resetCtx.run(resetAllBtn, async () => {
      const res = await resetAllSettingsToDefaults(spec);
      return { res, rerender: res.resetCount > 0 };
    });
  });

  actions.appendChild(resetGroupBtn);
  actions.appendChild(resetAllBtn);

  if (typeof options.onClose === "function") {
    const doneBtn = el(
      doc,
      "button",
      "nyahr-gsp-btn nyahr-gsp-btn--primary",
      localizeText(spec, "NYAHR_HUB.SettingsPanel.Done", "Done")
    );
    doneBtn.type = "button";
    doneBtn.dataset.action = "done";
    doneBtn.addEventListener("click", () => options.onClose());
    actions.appendChild(doneBtn);
  }

  footer.appendChild(footerNote);
  footer.appendChild(actions);
  shell.appendChild(footer);

  HOST_BINDINGS.set(containerEl, bindingMap);
  containerEl.replaceChildren(shell);
  return shell;
}

/**
 * Create a Foundry v14 `ApplicationV2` subclass bound to `spec`, suitable for
 * passing directly to `game.settings.registerMenu(moduleId, "settings", { type })`.
 */
export function createSettingsPanelClass(spec) {
  if (!spec || typeof spec !== "object" || !spec.moduleId) {
    throw new TypeError("createSettingsPanelClass requires a spec object with moduleId.");
  }
  const panelId = resolvePanelId(spec);
  const extraClasses = Array.isArray(spec.classes) ? spec.classes.filter(Boolean) : [];
  const width = Number.isFinite(Number(spec.width)) ? Math.max(460, Number(spec.width)) : 860;
  const height = Number.isFinite(Number(spec.height)) ? Math.max(380, Number(spec.height)) : 620;

  return class NyahrGroupedSettingsPanel extends BaseApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: panelId,
      classes: [PANEL_APP_CLASS, ...extraClasses],
      tag: "div",
      position: { width, height },
      window: {
        resizable: true,
        minimizable: true,
        icon: spec.icon || "fa-solid fa-sliders",
        title: spec.title || `${spec.moduleId} Settings`
      }
    };

    constructor(options = {}) {
      super(options);
      this.spec = spec;
      this.panelId = panelId;
      const firstTab = Array.isArray(spec.tabs) && spec.tabs[0]?.id ? spec.tabs[0].id : "";
      this.uiState = {
        activeTab: options.tab || spec.initialTab || firstTab
      };
      this._hookCleanup = null;
      this._contentHost = null;
      const existing = ACTIVE_PANELS.get(panelId);
      if (!existing || !existing.rendered) {
        ACTIVE_PANELS.set(panelId, this);
      }
    }

    get title() {
      return localizeText(this.spec, this.spec.title, `${this.spec.moduleId} Settings`);
    }

    setTab(tabId) {
      if (tabId && Array.isArray(this.spec.tabs) && this.spec.tabs.some((t) => t.id === tabId)) {
        this.uiState.activeTab = tabId;
      }
    }

    _attachSettingSync() {
      this._detachSettingSync();
      const H = getHooks(this.spec);
      if (!H?.on || !H?.off) return;
      const modPrefix = `${this.spec.moduleId}.`;
      const onDelta = (keyOrDoc) => {
        const fullKey = String(typeof keyOrDoc === "string" ? keyOrDoc : keyOrDoc?.key || "");
        if (!fullKey.startsWith(modPrefix)) return;
        if (!this._contentHost || !this.rendered) return;
        const settingKey = fullKey.slice(modPrefix.length);
        syncSettingRowInPlace(this._contentHost, this.spec, settingKey);
      };
      H.on("updateSetting", onDelta);
      H.on("clientSettingChanged", onDelta);
      this._hookCleanup = () => {
        H.off("updateSetting", onDelta);
        H.off("clientSettingChanged", onDelta);
      };
    }

    _detachSettingSync() {
      if (typeof this._hookCleanup === "function") {
        try {
          this._hookCleanup();
        } catch {
          /* ignore */
        }
        this._hookCleanup = null;
      }
    }

    async _prepareContext() {
      return {
        spec: this.spec,
        uiState: this.uiState
      };
    }

    async _renderHTML() {
      const doc = this.element?.ownerDocument || globalThis.document;
      const host = doc.createElement("div");
      host.className = "nyahr-gsp-root";
      this._contentHost = host;
      renderGroupedSettingsDOM(host, this.spec, {
        doc,
        state: this.uiState,
        onClose: () => this.close()
      });
      this._attachSettingSync();
      return host;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    async close(options) {
      this._detachSettingSync();
      this._contentHost = null;
      if (ACTIVE_PANELS.get(this.panelId) === this) {
        ACTIVE_PANELS.delete(this.panelId);
      }
      try {
        this.spec.onClose?.();
      } catch {
        /* isolate consumer close error */
      }
      return super.close(options);
    }
  };
}

/**
 * Open or focus a singleton grouped-tab settings panel identified by `spec.id || spec.moduleId`.
 */
export function openGroupedSettingsPanel(spec, options = {}) {
  const panelId = resolvePanelId(spec);
  let instance = ACTIVE_PANELS.get(panelId);
  if (!instance) {
    const PanelClass = createSettingsPanelClass(spec);
    instance = new PanelClass({ tab: options.tab || spec.initialTab });
    ACTIVE_PANELS.set(panelId, instance);
  } else {
    instance.spec = spec;
    if (options.tab) instance.setTab(options.tab);
  }

  let renderResult = null;
  if (typeof instance.render === "function") {
    try {
      renderResult = instance.render({ force: true });
    } catch {
      renderResult = instance.render(true);
    }
  }
  if (renderResult && typeof renderResult.then === "function") {
    renderResult.then(() => {
      if (instance.rendered && typeof instance.bringToFront === "function") {
        instance.bringToFront();
      }
    }).catch(() => {});
  } else if (instance.rendered && typeof instance.bringToFront === "function") {
    instance.bringToFront();
  }
  return instance;
}

export function getGroupedSettingsPanelInstance(panelId) {
  return ACTIVE_PANELS.get(String(panelId || "")) || null;
}
