<div align="center">

<img src="docs/images/logo.png" alt="Prompt Lens Logo" width="96" height="96" />

# Prompt Lens · 词镜

**Right-click any web image to reverse-engineer accurate EN/ZH replication prompts and structured JSON for Nano Banana & GPT Image.**

<p>
  <a href="README.md">简体中文</a> ·
  <a href="README_en.md"><strong>English</strong></a>
</p>

<p>
  <a href="https://chromewebstore.google.com/detail/ogifglifjghgiijicchimefdmccoloai"><img src="https://img.shields.io/badge/Chrome%20Web%20Store-Install-1a73e8?style=flat-square&logo=googlechrome&logoColor=white" alt="Install from Chrome Web Store" /></a>
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4d728f?style=flat-square" alt="Chrome Manifest V3" />
  <a href="https://github.com/chnesama/prompt-lens-extension/releases/latest"><img src="https://img.shields.io/badge/version-1.0.0-2c5270?style=flat-square" alt="Version 1.0.0" /></a>
  <img src="https://img.shields.io/badge/dependencies-zero%20build-5c7c66?style=flat-square" alt="Zero Dependencies" />
  <a href="https://github.com/chnesama/prompt-lens-extension/actions/workflows/ci.yml"><img src="https://github.com/chnesama/prompt-lens-extension/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6d6a63?style=flat-square" alt="MIT License" /></a>
</p>

</div>

<p align="center">
  <img src="docs/images/sidepanel-showcase.png" alt="Prompt Lens Side Panel in Light and Dark Mode" width="100%" />
</p>

---

## Why Prompt Lens?

Most "image-to-prompt" tools produce vague aesthetic descriptions that lose materials, proportions, typography, lighting geometry, and object placement when fed back into an image generator.

**Prompt Lens** is a lightweight, zero-backend Chrome / Edge Manifest V3 Side Panel extension built specifically for **side-by-side replication** with modern vision and image-generation models (such as **Nano Banana** and **GPT Image**):

- **Replication-first prompting** — enforces concrete descriptions of materials, scale, spatial contacts, lighting direction, lens optics, verbatim text transcription (never translated), and a dedicated `must_keep` checklist.
- **Strict Structured JSON + Editable Prompt** — outputs a schema-validated 14-field JSON alongside a ready-to-copy standalone `prompt`. Edit the prompt directly in the side panel and copy either the text or synced clean JSON (with `uncertain` analysis metadata automatically stripped).
- **Resilient 4-layer web image acquisition** — works even on overlay-shielded or hotlink-protected pages (Pinterest, Xiaohongshu, Instagram, etc.) via an automatic fallback chain:
  `Direct Fetch` → `Temporary DNR Referer` → `Content-Script DOM / Canvas Export` → `Visible Tab Crop`.
- **High-resolution 5 MP upload** — static JPEG / PNG / WebP images up to **5,000,000 pixels** (and ≤ 12 MiB) are passed through **losslessly without re-encoding**; larger or rotated images are safely downscaled locally with EXIF orientation applied.
- **Automatic 17-ratio matching** — computes exact aspect ratio and matches the nearest of 17 standard generation ratios (`1:1`, `4:5`, `5:4`, `3:4`, `4:3`, `2:3`, `3:2`, `10:16`, `16:10`, `9:16`, `16:9`, `1:2`, `2:1`, `9:21`, `21:9`, `1:3`, `3:1`) using log-ratio distance.
- **Full Bilingual EN / ZH UI** — side panel, settings page, context menu, and all status/error messages automatically adapt to your browser language (`default_locale: en`), with a manual **Auto / 简体中文 / English** override in Settings.
- **Bilingual EN / ZH prompt output** — toggle prompt output language in one click from the side panel or settings. In Chinese mode, JSON keys and `image_type` stay English while all descriptive values are in Simplified Chinese (in-image text remains verbatim).
- **Light / Dark / System themes** — warm paper editorial light mode (`#fffcf9`) and low-glare darkroom charcoal mode (`#171716`), preloaded before first paint with zero white flash.
- **Local-only BYOK privacy** — bring your own **Gemini**, **OpenAI**, or **OpenAI-compatible relay** API keys. Images go directly from your browser to your chosen model provider with no intermediary backend.

---

## Quick Start

### Option 1: Install from Chrome Web Store (Recommended)

Open **[Prompt Lens on Chrome Web Store](https://chromewebstore.google.com/detail/ogifglifjghgiijicchimefdmccoloai)** and click **Add to Chrome** for one-click installation and automatic updates (works in Chrome, Edge, and other Chromium browsers).

### Option 2: Manual Install (Release ZIP or Load Unpacked)

No `npm install`, no bundler, and no build step required. Download `prompt-lens-1.0.0.zip` from [Releases · Prompt Lens 1.0.0](https://github.com/chnesama/prompt-lens-extension/releases/latest) and unzip it, or clone from source:

1. Clone this repository (or unzip the Release zip):
   ```bash
   git clone https://github.com/chnesama/prompt-lens-extension.git
   ```
2. Open Chrome and navigate to `chrome://extensions/` (or `edge://extensions/` in Edge).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the unzipped folder (or `extension/` inside this repository).
5. Click the **Prompt Lens** icon in the toolbar to open the side panel, open **Settings**, add your Gemini / OpenAI / Relay API key, click **Test Connection**, and save.

### Ways to Analyze an Image

- **Webpage right-click**: Right-click any image (including `<img>`, `<picture>`, CSS background images, `<canvas>`, `<svg>`, or `<video>` frames) and choose **Reverse Image Prompt** (`反推提示词`).
- **Drag & drop**: Drag a local image file directly into the side panel.
- **Clipboard paste**: Focus the side panel and press `⌘V` / `Ctrl+V` to analyze a screenshot.
- **Local file picker**: Click **Image** in the side panel header.

---

## Supported Model Providers (BYOK)

<p align="center">
  <img src="docs/images/options-showcase.png" alt="Prompt Lens Settings Page" width="92%" />
</p>

| Provider | Endpoint / Protocol | Structured Output & Vision Details |
| --- | --- | --- |
| **Google Gemini (Official)** | `generativelanguage.googleapis.com/v1beta/models/...:generateContent` | High-resolution vision (`MEDIA_RESOLUTION_HIGH`), `responseJsonSchema`, thinking-part filtering, and automatic 400 fallback for older models |
| **OpenAI (Official)** | `api.openai.com/v1/responses` | Responses API with `detail: high`, strict `json_schema`, and refusal handling |
| **OpenAI-Compatible Relays** | Any custom Base URL (`/v1/chat/completions`, `/v1beta/openai`, etc.) | Multiple relays supported; **Test Connection** automatically probes and downgrades capability (`json_schema` → `json_object` → `prompt_only`) across HTTP `400` / `422` |

If a model's first response misses a required schema field, Prompt Lens runs **at most one automatic repair round** and falls back gracefully to a partial prompt warning if a usable `prompt` string is present.

---

## Privacy & Permissions

- **Zero backend servers**: Images and prompts are transmitted solely between your browser and the model API endpoint you explicitly configure.
- **Local storage only**: API keys live exclusively in `chrome.storage.local` (never synced to cloud accounts and removed automatically on uninstall). Only the **latest single analysis** is cached locally using split text/image storage keys, and can be cleared in one click without removing API keys.
- **Minimal permissions & scoped Referer injection**: No redundant `tabs` or `activeTab` permissions. Temporary `declarativeNetRequest` session rules are strictly scoped to this extension's own `initiatorDomains` and removed immediately after fetching hotlink-protected images.
- **Privacy Policy**: See the full bilingual [Privacy Policy](https://chnesama.github.io/prompt-lens-extension/privacy.html) (source in [`docs/privacy.html`](docs/privacy.html)).

---

## Customizing Prompts & Development

The single source of truth for all system instructions, user templates, and the JSON schema lives in [`反推指令/`](%E5%8F%8D%E6%8E%A8%E6%8C%87%E4%BB%A4/README.md):

- `system_prompt.txt` / `system_prompt_zh.txt` — English & Chinese system instructions
- `user_message_template.txt` / `user_message_template_zh.txt` — conditional user & repair templates
- `output_schema.json` — shared strict JSON Schema (used for both API validation and CSP-safe local validation)

After editing any file in `反推指令/`, sync it into the extension bundle and run the Node test suite (requires Node.js 20+, zero external npm packages):

```bash
cd extension
npm run sync-prompts   # Syncs ../反推指令/ -> src/prompts/bundled.js
npm test               # Runs all zero-dependency unit & sidepanel restore tests
npm run pack           # Builds a clean Chrome Web Store zip -> ../dist/prompt-lens-1.0.0.zip
```

---

## Repository Structure

```text
.
├── .github/workflows/ci.yml      # GitHub Actions CI (unit tests + release zip check)
├── extension/                    # Load this folder directly as an unpacked Chrome MV3 extension
│   ├── manifest.json             # MV3 manifest (v1.0.0, default_locale: en)
│   ├── _locales/                 # Localized store names, descriptions, and context menu titles
│   ├── assets/                   # Transparent RGBA icons (16/32/48/128) & seamless bg-pattern.svg
│   ├── src/
│   │   ├── background/           # MV3 service worker (serialized menus, install onboarding, sidePanel, tab capture)
│   │   ├── content/              # Element picker (overlay piercing, srcset, canvas/svg/video export)
│   │   ├── sidepanel/            # Editorial side panel UI, 4-layer acquire.js, 5 MP preprocess.js
│   │   ├── options/              # Settings page (providers, capability probe, theme, cache control)
│   │   ├── providers/            # Gemini, OpenAI Responses, OpenAI-compatible relays & auto-repair
│   │   ├── prompts/              # Auto-generated prompt & schema bundle (bundled.js)
│   │   └── shared/               # Bilingual i18n, binary image header parser, 17-ratio math, validator, storage, theme
│   ├── scripts/                  # sync-prompts.mjs & Chrome Web Store pack.mjs
│   └── tests/                    # Zero-dependency Node tests with self-contained fixtures
├── 反推指令/                      # Prompt engineering source of truth (EN/ZH prompts, schema, samples)
├── 品牌素材/                      # High-resolution transparent logo master assets
├── docs/                         # GitHub Pages privacy policy (privacy.html) & README visuals
├── CHANGELOG.md                  # Release changelog
├── README.md                     # Simplified Chinese documentation (primary)
├── README_en.md                  # English documentation
└── LICENSE                       # MIT License
```

---

## License

Released under the [MIT License](LICENSE).
