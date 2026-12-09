# Changelog

All notable changes to **词镜 · Prompt Lens** will be documented in this file.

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
