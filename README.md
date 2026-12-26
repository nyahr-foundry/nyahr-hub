# NYAHR Module Hub

> A system-agnostic module hub and governance dashboard for the NYAHR Foundry VTT ecosystem. Discover installed modules automatically, search settings across modules, switch client quality presets in one click, export or import campaign profiles with diff previews, run parallel health diagnostics, and browse the online open-source catalog.

- **Module ID**: `nyahr-hub`
- **Version**: `1.0.1`
- **Foundry VTT Compatibility**: v13 – v14 (verified on `14.371`)
- **Game Systems**: System-agnostic (Foundry VTT v13 / v14)
- **License**: MIT (`Copyright (c) 2026 NYAHR Foundry Team`)

## Features

- **Three-Tier Zero-Hardcoding Discovery**: Detects modules via explicit `registerModule` calls, declarative `flags.nyahrHub` manifest metadata, or automatic heuristics (`nyahr-*` prefix, title/author signature, and custom user-enrolled IDs).
- **Unified Command Deck (ApplicationV2)**: Four-tab interface (`Deck`, `Settings & Profiles`, `Health & Diagnostics`, `Catalog & Updates`) with zero idle runtime overhead when closed.
- **Optional Reversible Sidebar Consolidation**: Gather NYAHR scene control buttons into a single floating Tactical Toolbox with up to 3 pinned favorites, or disable at any time to restore Foundry's native sidebar.
- **Cross-Module Aggregated Settings & Quality Presets**: Search settings across all managed modules and switch between `Eco / Static`, `Balanced`, and `Ultra` client performance presets in one click.
- **Campaign Profile Snapshots**: Export sanitized ecosystem settings to JSON and import with a live diff preview across World and Client scopes.
- **Parallel Health Diagnostics**: Calls each active module's `api.mcp.healthCheck()` with per-module error isolation and produces sanitized Markdown diagnostic reports.
- **Asynchronous Online Catalog & Update Radar**: Fetches remote `catalog.json` feeds non-blockingly with local cache fallback when offline.

## Installation

### Foundry VTT Manifest URL (Recommended)

1. Open Foundry VTT and go to **Add-on Modules -> Install Module**.
2. Paste the following Manifest URL into the **Manifest URL** field and click **Install**:

```text
https://github.com/nyahr-foundry/nyahr-hub/releases/latest/download/module.json
```

3. Launch your World, open **Manage Modules**, and enable **NYAHR Module Hub**.

## Compatibility

- **Foundry VTT**: Minimum `v13`, Verified `v14.371`, Maximum `v14`
- **Systems**: System-agnostic (Foundry VTT v13 / v14)
- **Required Dependencies**: None (100% standalone)
- **Languages**: English (`en`), Simplified Chinese (`zh-Hans`, `zh-CN`, `cn`)

## Usage & API

- Open the hub via the left scene controls button (`Open NYAHR Hub`), the sidebar launch button, or the default keybinding **`Alt+Shift+N`**.
- Programmatic API: `game.modules.get("nyahr-hub").api` (also aliased at `globalThis.nyahrHub`) exposes `open(tabId)`, `registerModule(spec)`, `getDiscoveredModules()`, `runHealthAudit()`, `applyQualityPreset(tier)`, `exportEcosystemProfile()`, `importEcosystemProfile()`, `refreshCatalog()`, `toggleToolbox()`, and `mcp.healthCheck()`.
- Shared Settings Panel SDK: sibling modules can reuse `openGroupedSettingsPanel(spec)` and `createSettingsPanelClass(spec)` for consistent tabbed configuration dialogs.

## NYAHR Foundry Ecosystem

Part of the open-source [**NYAHR Foundry**](https://github.com/nyahr-foundry) module collection. Install [**NYAHR Module Hub**](https://github.com/nyahr-foundry/nyahr-hub) for unified discovery, aggregated cross-module settings search, one-click quality presets, health diagnostics, and online update checks.

## Support & Issues

Report bugs or feature requests on [GitHub Issues](https://github.com/nyahr-foundry/nyahr-hub/issues).

## License

Released under the [MIT License](https://github.com/nyahr-foundry/nyahr-hub/blob/main/LICENSE).
