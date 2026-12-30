# Changelog

All notable changes to **词镜 · Prompt Lens** will be documented in this file.

## [1.1.0] - 2026-12-30

### Changed
- **Upgraded EN & ZH reverse-prompting instructions (`system_prompt.txt` / `system_prompt_zh.txt`)** for higher side-by-side replication accuracy across Gemini, GPT, and Claude vision models, optimized for both **full copyable JSON** and standalone **`prompt`** workflows:
  - **Full-JSON-first clarity**: explicitly treats all 13 non-`uncertain` fields as live generation inputs—banning hedging (`"A or B"`, `"maybe"`), meta-notes, and leading-space hex values outside `uncertain`, while focusing `subjects` on 1–5 primary/secondary subjects.
  - **Spatial & pose precision**: adds frame-share & edge-margin anchoring, strict viewer-left / viewer-right disambiguation (preventing mirror flips), explicit foreground-to-background occlusion chains, leading lines, intentional border/crop cues (including multi-panel collages and Dutch tilts), and mandatory key pose/gaze cues inside `prompt`.
  - **Observable physical fidelity & dual-anchored optics**: describes ambiguous structures by visible form rather than guessed category labels; pairs focal/depth estimates with sharp-vs-soft evidence; maps lighting & shadows to exact lit vs shaded surfaces; faithfully preserves direct flash, halftone dots, grain, and highlight bloom instead of over-polishing.
  - **Cleaner multi-line text & surface anchoring**: requires every text element to specify both frame position and the exact surface/backdrop it sits on, and switches multi-line breaks in `text_elements[].content` from `" / "` to standard `\n` (eliminating literal `/` artifacts across all fields).

## [1.0.0] - 2026-12-05

### Added
- Chrome / Edge Manifest V3 Side Panel extension for side-by-side image prompt replication (Nano Banana / GPT Image).
- Resilient 4-layer web image acquisition chain: direct fetch, temporary scoped `declarativeNetRequest` Referer header, DOM / Canvas / SVG / Video export, and visible tab crop fallback.
- Local image preprocessing up to 5 MP with lossless passthrough (≤ 5 MP & ≤ 12 MiB), EXIF orientation handling (including JPEG with APP1 XMP), and automatic 17-ratio matching.
- Full bilingual English / Simplified Chinese extension UI (`default_locale: "en"`) with automatic browser locale detection and instant manual switching (`Auto / 简体中文 / English`) in Settings, including localized context menus, side panel, options page, and error messages.
- Bilingual EN / ZH reverse-prompting modes with editable standalone `prompt` and schema-validated 14-field structured JSON (plus 1 automatic repair pass and graceful partial fallback).
- BYOK provider support for Google Gemini official API, OpenAI Responses API, and multiple OpenAI-compatible relays with automatic capability probing (`json_schema` → `json_object` → `prompt_only`).
- Editorial warm-paper light mode (`#fffcf9`), darkroom charcoal dark mode (`#171716`), and system theme with flash-free preload.
- Split text/image local caching for the latest single record with one-click cache and API key clearing.
- Zero-dependency test suite (`npm test`) and Chrome Web Store release packager (`npm run pack`).
