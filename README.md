# ToneSync

100% client-side Adobe After Effects (`.aep`, `.ffx`) and Premiere Pro (`.prproj`) version converter and project inspector supporting **CC 2014 to 2026**, running entirely in local browser RAM with zero server uploads and no file size caps.

Part of **ToneBench Studio** by **[@tfbagas](https://youtube.com/@tfbagas)**.

## Core Capabilities

- **Binary RIFX & Gzip-XML Version Patching:** Detects and patches After Effects RIFX containers (`.aep` `Egg!` and `.ffx` `FaFX` `head` / `svap` chunks) and Gzip-compressed or plain UTF-8 Premiere Pro XML (`.prproj` `<Project Version="...">`) across **CC 2014 through 2026**.
- **Split-Pane Project Inspector:** Audits compositions/sequences with layer timelines, linked media paths, applied effects, fonts, third-party plugin dependencies, and expressions before opening Adobe apps.
- **`W0..W6` RIFX Hex Debug:** Inspects binary `head` chunk words and `svap` `PF_VERSION` bytes (or Premiere XML version headers) live before and after patching.
- **Multi-Version `.ZIP` Pack Export:** Bundles `.aep` / `.ffx` files into three compatibility folders (`2024 to 2026`, `2020 to 2023`, `CC 2014`) with a generated `README_Compatibility.txt`.
- **XMP Edit History Stripper:** Trims bloated `<xmpMM:History>` logs inside `.aep` files and recalculates RIFX chunk sizes safely while keeping `CreatorTool` intact.
- **ES6-to-Legacy ExtendScript Helper:** Flags CC 2019+ JavaScript expression syntax (`const`/`let`/arrow functions) when targeting CC 2014 to CC 2018 and transpiles to ES3 ExtendScript with one click.
- **Offline PWA & Local Preferences:** Persists default target versions, output file naming patterns, and batch Auto-ZIP settings in `localStorage`, with deep-link `?target=` support and offline caching.

## Local Setup

```bash
npm install
npm run dev
```

Build and run unit tests:

```bash
npm test
npm run build
```

## Creator & Ecosystem

Built by **@tfbagas** (Bagaskoro Wisnu) as part of the **[ToneBench Studio](https://tonebenchstudio.pages.dev)** creative utility suite:

- **ToneBench Studio:** https://tonebenchstudio.pages.dev
- **YouTube:** https://youtube.com/@tfbagas
- **Support on SociaBuzz:** https://sociabuzz.com/tfbagas/tribe
- **Presets & LUTs:** https://sociabuzz.com/tfbagas/shop
