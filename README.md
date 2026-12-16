<div align="center">

<img src="docs/images/logo.png" alt="词镜 Prompt Lens Logo" width="96" height="96" />

# 词镜 · Prompt Lens

**在任意网页右键选中图片，精准反推中/英文生图提示词与结构化 JSON，直接用于 Nano Banana / GPT Image 复刻画面。**

<p>
  <a href="README.md"><strong>简体中文</strong></a> ·
  <a href="README_en.md">English</a>
</p>

<p>
  <a href="https://chromewebstore.google.com/detail/ogifglifjghgiijicchimefdmccoloai"><img src="https://img.shields.io/badge/Chrome%20Web%20Store-%E7%AB%8B%E5%8D%B3%E5%AE%89%E8%A3%85-1a73e8?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome 应用商店安装" /></a>
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4d728f?style=flat-square" alt="Chrome Manifest V3" />
  <a href="https://github.com/chnesama/prompt-lens-extension/releases/latest"><img src="https://img.shields.io/badge/version-1.0.0-2c5270?style=flat-square" alt="版本 1.0.0" /></a>
  <img src="https://img.shields.io/badge/%E9%9B%B6%E4%BE%9D%E8%B5%96-%E5%85%8D%E6%9E%84%E5%BB%BA%E7%9B%B4%E6%8E%A5%E5%8A%A0%E8%BD%BD-5c7c66?style=flat-square" alt="零依赖免构建" />
  <a href="https://github.com/chnesama/prompt-lens-extension/actions/workflows/ci.yml"><img src="https://github.com/chnesama/prompt-lens-extension/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6d6a63?style=flat-square" alt="MIT 开源协议" /></a>
</p>

</div>

<p align="center">
  <img src="docs/images/sidepanel-showcase.png" alt="词镜 Prompt Lens 浅色与深色侧栏实景展示" width="100%" />
</p>

---

## 为什么做「词镜」？

市面上大多数图生词工具只给一段泛泛的氛围描述，重新送进生图模型后，材质纹理、物体尺度、版式文字、光位角度经常完全走样。

**词镜 · Prompt Lens** 是一款纯本地运行、无任何第三方后端的 Chrome / Edge Manifest V3 侧边栏扩展，专门面向 **Nano Banana / GPT Image 等前沿生图模型的「并排复刻」场景**设计：

- **复刻级反推指令**：强制拆解主体材质、尺度比例、接触关系、被裁切边缘、镜头光学与光位色温；画面文字逐字照抄不翻译，并给出关键保留项 `must_keep` 与可能不准的地方 `uncertain`。
- **可编辑提示词 + 严格结构化 JSON**：同时生成开箱即用的自然语言 `prompt` 与经过本地严格 Schema 校验的 14 字段结构化 JSON。在侧栏修改提示词后，会自动同步进可复制 JSON（复制 JSON 时自动剔除仅分析用的 `uncertain` 字段）。
- **四层网页取图降级链**：针对小红书、Pinterest、Instagram 等带透明遮罩层或防盗链的网页，自动穿透并依次尝试：
  `直接下载原图` → `临时 DNR 补全 Referer` → `页面 DOM / Canvas 导出` → `当前可见视口截图裁剪`。
- **500 万像素高清无损直传**：宽 × 高 ≤ 500 万像素且体积 ≤ 12 MiB 的静态 JPG / PNG / WebP **直接原字节送模，不做二次有损重编码**；超限或带 EXIF 旋转的图片在本地安全校准方向并高质量缩放。
- **17 种画幅比例自动匹配**：精确计算原图比例并按对数距离自动匹配最接近的常用生图比例（`1:1`、`4:5`、`5:4`、`3:4`、`4:3`、`2:3`、`3:2`、`10:16`、`16:10`、`9:16`、`16:9`、`1:2`、`2:1`、`9:21`、`21:9`、`1:3`、`3:1`）。
- **全界面中 / 英文自适应**：侧边栏、设置页、右键菜单与全部提示报错均内置中英双语（默认 `default_locale: en` 面向全球 Chrome 商店）；自动跟随浏览器语言，也可在设置页随时手动切换「跟随浏览器 / 简体中文 / English」。
- **一键中 / 英文反推**：侧栏顶栏和设置页均可随时切换提示词输出语言。中文模式下，生图提示词为简体中文，完整 JSON 保持英文键名、冒号后的描述为中文（画面原文不翻译）。
- **浅色暖纸 / 深色暗房主题**：默认 `#fffcf9` 温润暖纸浅色模式，支持一键切换深色模式或跟随系统，首帧渲染前同步加载主题，杜绝深色模式闪白。
- **自带密钥（BYOK），纯本地隐私**：直连你自己的 **Gemini 官方**、**OpenAI 官方**或任意 **OpenAI 兼容中转站**，图片不经过任何额外中转服务器。

---

## 快速安装

### 方式一：Chrome 应用商店一键安装（推荐）

前往 **[Chrome 应用商店 — 词镜 · Prompt Lens](https://chromewebstore.google.com/detail/ogifglifjghgiijicchimefdmccoloai)**，点击 **「添加至 Chrome」** 即可完成安装并接收后续自动更新（Chrome / Edge 等 Chromium 内核浏览器均支持）。

### 方式二：下载发布包或源码手动加载（无需构建）

零 `npm` 依赖，无需编译打包，可直接从 [Releases · Prompt Lens 1.0.0](https://github.com/chnesama/prompt-lens-extension/releases/latest) 下载 `prompt-lens-1.0.0.zip` 解压，或克隆仓库加载：

1. 克隆本仓库（或直接下载解压 Release 中的 `prompt-lens-1.0.0.zip`）：
   ```bash
   git clone https://github.com/chnesama/prompt-lens-extension.git
   ```
2. 在 Chrome 地址栏打开 `chrome://extensions/`（Edge 打开 `edge://extensions/`）。
3. 打开右上角 **「开发者模式」**。
4. 点击 **「加载已解压的扩展程序」**，选择解压后的文件夹（或仓库内的 `extension/` 文件夹）。
5. 点击浏览器工具栏上的邮票图标打开侧栏 → 点击右上角 **「设置」** → 填入 Gemini / OpenAI / 中转站 API 密钥 → 点击 **「测试连接」** 并保存即可开始使用。

### 支持 4 种送图方式

- **网页右键取图**：在任意网页图片（`<img>`、`<picture>`、CSS 背景图、`<canvas>`、`<svg>`、`<video>` 画面帧）上右键 → 选择 **「反推提示词」**。
- **拖拽图片**：将本地图片直接拖入侧边栏任意位置。
- **粘贴截图**：在侧边栏按 `⌘V` / `Ctrl+V` 直接粘贴剪贴板截图。
- **选择本地文件**：点击侧边栏顶部 **「选图」** 按钮。

---

## 支持的模型服务（BYOK）

<p align="center">
  <img src="docs/images/options-showcase.png" alt="词镜 Prompt Lens 设置页展示" width="92%" />
</p>

| 服务商类型 | 接口协议 | 视觉与结构化输出能力 |
| --- | --- | --- |
| **Gemini 官方** | `generativelanguage.googleapis.com/v1beta/models/...:generateContent` | 自动开启高分辨率看图（`MEDIA_RESOLUTION_HIGH`）、`responseJsonSchema`、自动过滤思考链（`thought`）片段，兼容旧型号 400 自动回退 |
| **OpenAI 官方** | `api.openai.com/v1/responses` | 原生 Responses API，`detail: high` + 严格 `json_schema` + 安全拒答识别 |
| **OpenAI 兼容中转站** | 任意自定义 Base URL（自动规范 `/v1/chat/completions`、`/v1beta/openai` 等路径） | 支持添加多个中转站；点击 **「测试连接」** 自动探测并兼容 HTTP `400` / `422` 档位降级（`严格 JSON Schema` → `JSON Object` → `仅提示词约束`） |

若模型首次输出出现字段缺漏，插件会自动触发 **最多 1 次结构修复请求**；若修复后仍缺部分次要字段但已有可用 `prompt`，会温和降级展示提示词并给出提示。

---

## 隐私与安全设计

- **无自建后端**：图片与提示词仅从你的浏览器直发至你在设置页主动填写的模型服务商接口。
- **仅存本机**：API 密钥仅保存在浏览器本地 `chrome.storage.local`，不同步到云端账号，卸载扩展即自动清除。本地仅以「文本与图片分键存储」的方式保留**最近一次**反推记录（避免编辑提示词时反复重写大图），可随时一键 **「清除所有缓存」**（不影响已保存密钥）。
- **最小化权限与防盗链规则**：不申请 `tabs` / `activeTab` 等非必要权限；防盗链补全使用的临时 `declarativeNetRequest` 会话规则严格限定在扩展自身 `initiatorDomains`，取图结束立即在 `finally` 中清除。
- **完整隐私政策**：详见 [隐私政策 / Privacy Policy](https://chnesama.github.io/prompt-lens-extension/privacy.html)（源码见 [`docs/privacy.html`](docs/privacy.html)）。

---

## 自定义反推指令与本地测试

所有反推指令与输出结构定义以 [`反推指令/`](%E5%8F%8D%E6%8E%A8%E6%8C%87%E4%BB%A4/README.md) 目录为唯一源文件：

- `system_prompt.txt` / `system_prompt_zh.txt`：英文 / 中文系统提示词
- `user_message_template.txt` / `user_message_template_zh.txt`：含条件标签的用户消息与自动修复模板
- `output_schema.json`：统一严格 JSON Schema

修改任意指令文件后，在 `extension/` 目录运行同步与测试命令（需 Node.js 20+，无需安装依赖），再到 `chrome://extensions/` 点击重新加载即可生效：

```bash
cd extension
npm run sync-prompts   # 将 ../反推指令/ 同步生成至 src/prompts/bundled.js
npm test               # 运行全部零依赖单元测试与侧栏状态恢复测试
npm run pack           # 打包干净的 Chrome 商店发布包 -> ../dist/prompt-lens-1.0.0.zip
```

---

## 仓库目录结构

```text
.
├── .github/workflows/ci.yml      # GitHub Actions 自动测试与打包验证
├── extension/                    # 可直接加载到 Chrome / Edge 的 MV3 扩展本体
│   ├── manifest.json             # Manifest V3 配置（v1.0.0，default_locale: en）
│   ├── _locales/                 # 浏览器多语言名称、简介与右键菜单文案
│   ├── assets/                   # 四尺寸真透明邮票图标（16/32/48/128）与无缝背景纹样 bg-pattern.svg
│   ├── src/
│   │   ├── background/           # MV3 Service Worker（串行菜单注册、首次安装引导、侧栏唤起、视口截图）
│   │   ├── content/              # 网页元素拾取脚本（遮罩穿透、srcset 选高清、Canvas/SVG/Video 导出）
│   │   ├── sidepanel/            # 侧边栏界面、四层取图 acquire.js、500 万像素预处理 preprocess.js
│   │   ├── options/              # 设置页（多服务商配置、连通性及能力探测、主题切换、缓存清理）
│   │   ├── providers/            # Gemini / OpenAI Responses / 中转站适配器与自动修复逻辑
│   │   ├── prompts/              # 自动同步生成的内置指令包（bundled.js）
│   │   └── shared/               # 双语 i18n、二进制图片头解析、17 比例计算、本地校验器、存储与主题控制器
│   ├── scripts/                  # 提示词同步脚本（sync-prompts.mjs）与商店打包脚本（pack.mjs）
│   └── tests/                    # 零依赖 Node 自动化测试与自包含测试夹具
├── 反推指令/                      # 提示词工程源文件（中/英文指令、Schema、花束基准样例）
├── 品牌素材/                      # 透明高清 Logo 母版素材
├── docs/                         # GitHub Pages 隐私政策页（privacy.html）与 README 展示图
├── CHANGELOG.md                  # 版本更新日志
├── README.md                     # 简体中文主页文档
├── README_en.md                  # 英文说明文档
└── LICENSE                       # MIT 开源协议
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
