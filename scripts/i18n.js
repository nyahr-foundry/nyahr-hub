/**
 * NYAHR Hub — Lightweight Localization Helper
 *
 * Pure ESM with zero DOM or Foundry global dependencies so it can be shared
 * cleanly across `scripts/engine/`, `scripts/runtime/`, and `scripts/ui/`.
 * Falls back gracefully to clean English strings when `game.i18n` is absent
 * (e.g., Node.js unit tests or offline preview workbench).
 */

function resolveI18n(i18nOrGame = null) {
  if (i18nOrGame) {
    if (typeof i18nOrGame.localize === "function" || typeof i18nOrGame.format === "function") {
      return i18nOrGame;
    }
    if (i18nOrGame.i18n) return i18nOrGame.i18n;
  }
  return globalThis.game?.i18n ?? null;
}

/**
 * Interpolate `{placeholder}` tokens into a fallback template string.
 * @param {string} template
 * @param {Record<string, any>} [data]
 * @returns {string}
 */
export function interpolateTemplate(template, data = {}) {
  if (typeof template !== "string") return "";
  if (!data || typeof data !== "object") return template;
  return template.replace(/\{([A-Za-z0-9_.-]+)\}/g, (match, token) => {
    if (
      Object.prototype.hasOwnProperty.call(data, token) &&
      data[token] !== undefined &&
      data[token] !== null
    ) {
      return String(data[token]);
    }
    return match;
  });
}

/**
 * Determine whether the active Foundry locale is Chinese (`zh*` or `cn`).
 * Defaults to `false` (English) when `game.i18n` is unavailable.
 * @param {any} [i18nOrGame]
 * @returns {boolean}
 */
export function isChineseLocale(i18nOrGame = null) {
  const i18n = resolveI18n(i18nOrGame);
  const lang = String(i18n?.lang || "").trim().toLowerCase();
  return lang === "cn" || lang.startsWith("zh");
}

/**
 * Return the active BCP-47 locale tag for `toLocaleTimeString` / `localeCompare`.
 * @param {any} [i18nOrGame]
 * @returns {string}
 */
export function getHubLocaleTag(i18nOrGame = null) {
  const i18n = resolveI18n(i18nOrGame);
  const lang = String(i18n?.lang || "").trim();
  if (!lang) return "en";
  if (lang.toLowerCase() === "cn") return "zh-CN";
  return lang;
}

/**
 * Localize an i18n key with a clean English fallback when running outside Foundry
 * or when a key is not yet loaded.
 * @param {string} key
 * @param {string} [fallback]
 * @param {any} [i18nOrGame]
 * @returns {string}
 */
export function hubLocalize(key, fallback = "", i18nOrGame = null) {
  if (typeof key === "string" && key) {
    const i18n = resolveI18n(i18nOrGame);
    try {
      if (typeof i18n?.has === "function" && i18n.has(key)) {
        const res = i18n.localize(key);
        if (typeof res === "string" && res) return res;
      } else if (typeof i18n?.localize === "function") {
        const res = i18n.localize(key);
        if (typeof res === "string" && res && res !== key) return res;
      }
    } catch {
      /* fallback */
    }
  }
  return fallback || key || "";
}

/**
 * Format an i18n key with `{placeholder}` substitution and graceful English fallback.
 * @param {string} key
 * @param {Record<string, any>} [data]
 * @param {string} [fallbackTemplate]
 * @param {any} [i18nOrGame]
 * @returns {string}
 */
export function hubFormat(key, data = {}, fallbackTemplate = "", i18nOrGame = null) {
  if (typeof key === "string" && key) {
    const i18n = resolveI18n(i18nOrGame);
    try {
      if (typeof i18n?.has === "function" && i18n.has(key) && typeof i18n?.format === "function") {
        const res = i18n.format(key, data);
        if (typeof res === "string" && res) return res;
      } else if (typeof i18n?.format === "function") {
        const res = i18n.format(key, data);
        if (typeof res === "string" && res && res !== key) return res;
      }
    } catch {
      /* fallback */
    }
  }
  return interpolateTemplate(fallbackTemplate || key || "", data);
}
