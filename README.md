<div align="center">

<img src="build/icon.png" width="92" height="92" alt="Pattern Studio Logo" />

# Pattern Studio · 纹样工坊

**From a single drop of ink, a sketch, or a simple shape to infinitely tiling, print-ready patterns.**

[![Build](https://github.com/dongyingwu/pattern-studio/actions/workflows/build.yml/badge.svg)](https://github.com/dongyingwu/pattern-studio/actions/workflows/build.yml)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-2a9d8f)
![Offline](https://img.shields.io/badge/100%25-Offline%20%26%20Local-e8c796)
![Print](https://img.shields.io/badge/colour-CMYK%20Print--Safe-6366f1)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20%E4%B8%AD%E6%96%87-475569)

[**Overview**](#why-pattern-studio) · [**Visual Tour**](#visual-tour) · [**Workflows**](#how-modules-connect) · [**Install & Build**](#installation--building-from-source) · [**Shortcuts**](#keyboard--canvas-shortcuts) · [**中文简介**](#-纹样工坊中文简介)

<br />

<img src="docs/screenshots/start-overview.png" width="100%" alt="Pattern Studio Start Workspace" />

</div>

---

## Why Pattern Studio?

**Pattern Studio** (`纹样工坊`) is an all-in-one, **100% offline** desktop and mobile creative suite for textile designers, illustrators, surface pattern artists, bookbinders, and 3D/game artists. It bridges generative art, format conversion, and mathematical tessellation inside one cohesive workspace:

- **Pure-Vector Ebru Fluid Marbling** — Drop classical mineral pigments onto a virtual water bath and rake them with stylus, comb, and vortex tools. Every fluid ripple is recorded as **adaptive, infinitely scalable SVG polygons**—not flat pixels.
- **6 Mathematical Tiling Frames + Live Edge-Wrap Ghosts** — Design inside **Square**, **Rectangle**, **Rhombus**, **Rhomboid**, **Hexagon**, and **Triangle** lattices (`Grid`, `Brick`, `Half-Drop`, `Mirror`, `6-Fold`, `180° Pair`, `Mirror Pair`). Drag any shape across a border and watch its twin appear on the opposite edge in real time.
- **Embedded Local WebAssembly Tracer** — Convert raster scans, illustrations, and ink line art (`PNG` / `JPG` / `GIF`) into clean multi-layer `SVG` paths or centerline strokes in milliseconds—completely locally.
- **Built-In CMYK Print-Safe Colour Proofing** — Toggle **CMYK print colours** globally to unlock C/M/Y/K + Opacity sliders, real-time **Total Ink Coverage (`TIC ≤ 300%`)** warnings, one-click **Snap to safe**, and coated-paper gamut clamping on export.
- **Native Desktop SVG Clipboard & Pop-Out Palettes** — Press `Ctrl/Cmd+C` and `Ctrl/Cmd+V` to copy and paste live vector shapes at exact physical dimensions (`mm`, `px`, `in`, `pt`) directly between Pattern Studio, **Inkscape**, and **Affinity Designer**. Detach tool panels (`↗`) into floating utility windows on multi-monitor setups.
- **Private & Offline by Design** — Enforced by strict Content-Security-Policy (`app://` custom protocol isolation) and automatic SVG sanitization. Zero cloud uploads, zero telemetry, zero accounts.

---

## How Modules Connect

```mermaid
flowchart LR
  subgraph Input["Start / Create"]
    IMP["Import File<br/>(PNG · JPG · SVG)"]
    KAL["Kaleidoscope<br/>(8 Mirror Chambers)"]
    MAR["Marbling Studio<br/>(Ebru Vector Ink)"]
  end

  subgraph Convert["1 · Source Converters"]
    TRC["Trace to Vector<br/>(Local WASM)"]
    RAS["Vector to Raster<br/>(Up to 8192 px PNG)"]
  end

  subgraph Pattern["2 · Seamless Studios"]
    RSM["Raster Seamless<br/>(6 Frames + Feather Blend)"]
    VSM["Vector Seamless<br/>(Nodes · Gradients · Booleans)"]
  end

  OUT["Print-Ready Export<br/>Seamless SVG & PNG<br/>(Optional CMYK-Safe)"]

  IMP --> TRC & RSM & VSM & RAS
  KAL -->|"Repeat Unit SVG"| OUT
  KAL -->|"Rendered Tile"| RSM
  MAR -->|"Mirrored Vector"| VSM
  MAR -->|"Rendered Bath"| RSM
  TRC -->|"Layered SVG"| VSM
  RAS -->|"Transparent PNG"| RSM
  VSM -->|"+ Add to Kaleidoscope"| KAL
  RSM & VSM --> OUT
```

---

## Visual Tour

### 1. Workspace, Smart File Routing & Themes

Drop any `JPG`, `PNG`, or `SVG` onto the **Start** screen and Pattern Studio automatically offers tailored one-click destinations. Switch effortlessly between **Dark** and **Light** themes and **English / 中文** across the main shell, all six modules, and popped-out tool windows.

| Dark Theme (Raster Import Routes) | Light Theme (SVG Import Routes) |
| :---: | :---: |
| <img src="docs/screenshots/start-overview.png" alt="Dark Theme Start Screen" /> | <img src="docs/screenshots/light-theme.png" alt="Light Theme Start Screen" /> |

---

### 2. Marbling Studio — Ebru Vector Fluid Physics

Simulate traditional Turkish/East Asian water marbling with real-time radial displacement and exponential tine falloff:

- **4 Fluid Tools**: **Drop** (expanding concentric pigment rings), **Stylus** (single fine needle), **Comb** (horizontal, vertical, or drag-following multi-tine rake for classic *Gel-Git* peacock chevrons), and **Swirl** (local vortices).
- **16 Pigment Slots & Custom Paper Grounds**: Preloaded with 8 classical mineral pigments (*Indigo, Madder red, Ochre, Ink green, Lead white, Gold, Black, Ultramarine*) + 8 custom slots and 5 custom paper swatches.
- **Pure SVG Output & Seamless Handoff**: Save directly as lossless `SVG`, or click **`Vector seamless →`** to open in Vector Seamless with an **auto-configured Mirrored Rectangle** frame so all four edges meet without a seam.

<img src="docs/screenshots/marbling.png" width="100%" alt="Marbling Studio Ebru Vector Ink" />

---

### 3. Vector Seamless Studio — Live Seam Ghosts, Nodes, Gradients & CMYK

Compose intricate vector repeats with real-time tessellation feedback:

- **Live Edge-Wrap Ghosts**: Shapes crossing any boundary of your **Square**, **Rectangle**, **Rhombus**, **Rhomboid**, **Hexagon**, or **Triangle** guide frame automatically wrap onto matching opposite edges as you drag.
- **Independent Guide Frame Selection**: Click **`Select frame`** to move, resize, or rotate the repeat frame while keeping your artwork stationary.
- **Full Vector Toolset**: Straight-line **Pen**, freehand **Brush**, configurable **Polygons & Stars** (`3–16` sides/points), **Convert to path**, sharp & smooth **Bézier node reshaping**, boolean geometry (**Combine**, **Subtract**, **Intersect**), 6-way alignment, and multi-stop **Linear / Elliptical gradients** editable directly on the canvas.

| Source Edit Canvas (Live Edge-Wrap Ghosts) | Pattern View (`Tile Box` Repeat Inspection) |
| :---: | :---: |
| <img src="docs/screenshots/vector-seamless-edit.png" alt="Vector Seamless Edit Canvas" /> | <img src="docs/screenshots/vector-seamless-pattern.png" alt="Vector Seamless Pattern Preview" /> |

#### Bézier Node Editing & Live CMYK Ink-Coverage Picker

<img src="docs/screenshots/vector-nodes-cmyk.png" width="100%" alt="Vector Node Editing and CMYK Print Picker" />

---

### 4. Kaleidoscope Optical Mirror Studio & Shared Vector Library

Experience an interactive multi-mirror optical chamber powered by built-in heritage motifs or **your own custom vectors**:

- **8 Mirror Systems**: `3-Mirror (60°)` hexagonal lattice, `V-Mirror` (`3–12` symmetry folds), `4-Mirror (90°)`, `Iso 45°`, `Star 30°`, `Sphere`, `Rect`, and `Taper`.
- **Custom Vector Elements**: Select any shape in Vector Seamless and click **`+ Add to kaleidoscope`**—then choose **`Vectors`** inside Kaleidoscope to tumble your own artwork inside the mirrors!
- **Heritage & Custom CMYK Palettes**: Choose *Original*, *Dunhuang*, *Tang sancai*, *Blue & white*, *Jade*, or a multi-stop *Custom* CMYK-safe gradient, paired with 5 backlight moods and `Dry` / `Oil` / `Zero-G` physics.
- **Mathematical Repeat Export**: Click **`Save repeat unit (SVG)`** to export an exact hexagonal, mirrored-square, or rosette SVG repeat unit ready to tile infinitely.

<img src="docs/screenshots/kaleidoscope.png" width="100%" alt="Kaleidoscope Optical Mirror Studio" />

---

### 5. Local WASM Trace to Vector & High-Res Vector to Raster

Convert seamlessly between pixel bitmaps and crisp vectors without leaving the app:

- **Trace to Vector**: Powered by an embedded local WebAssembly engine. Supports **Color** (`2–64` quantized SVG layers), **Line art → lines (strokes)** (centerline tracing preserving natural stroke width for Inkscape), and **Black and white** silhouettes—with speck filtering, curve smoothing, background removal, and `2000%` split-view zoom.
- **Vector to Raster**: Render any `.svg` to a crisp transparent `PNG` at exact widths from `16 px` up to **`8192 px`** with optional coated-paper CMYK gamut clamping.

| Trace to Vector (`Split` View · 98 ms WASM) | Vector to Raster (`Split` View · Transparent PNG) |
| :---: | :---: |
| <img src="docs/screenshots/trace-to-vector.png" alt="Trace to Vector Split View" /> | <img src="docs/screenshots/vector-to-raster.png" alt="Vector to Raster Split View" /> |

---

### 6. Raster Seamless Studio — Photo & Texture Tessellation

Turn photographs, scanned paintings, fabric swatches, or marbled renders into exact periodic `PNG` tiles:

- **6 Prototype Sampling Frames**: `Square`, `Rectangle`, `Rhombus` (*Diamond ♦ / Iso 60° / Wide*), `Rhomboid` (with *Snap exact period* for zero-warp bricks), `Hexagon` (*Pointy / Flat*), and `Triangle` (*6-Fold Star / 180° Pair / Mirror Pair*).
- **Seam Blending**: Choose **Pure Cut**, cosine **Edge Blend** (`0–45%` feather width), or **Mirror** symmetry.
- **Flexible Output**: Export a *Single Seamless Tile (Best)*, *2 × 2* or *3 × 3 Tiled Sheet*, or a *Single Shape Motif (Transparent)* from native `1×` up to `4096 px`.

<img src="docs/screenshots/raster-seamless.png" width="100%" alt="Raster Seamless Studio" />

---

## Installation & Building from Source

### Prebuilt Releases

Download ready-to-run installers from [**GitHub Releases**](https://github.com/dongyingwu/pattern-studio/releases):

| Platform | Package |
| :--- | :--- |
| **Windows (x64)** | `PatternStudio-Setup-1.0.0.exe` (Bilingual NSIS installer) |
| **macOS (Universal)** | `PatternStudio-1.0.0-mac-universal.dmg` / `.zip` (Apple Silicon & Intel) |
| **Linux (x64)** | `PatternStudio-1.0.0-linux-x64.AppImage` / `.deb` |
| **Android** | `PatternStudio-1.0.0.apk` |

### Run & Build Locally

**Prerequisites:** Node.js `22+` (plus JDK `17` & Android SDK `35` only if building the Android APK).

```bash
# 1. Install dependencies
npm install

# 2. Launch Pattern Studio in development mode
npm start

# 3. Run unit tests (CMYK, gradients, path geometry, i18n, SVG clipboard & sanitizer)
npm test

# 4. Run full Electron end-to-end suite
npx electron test/e2e-main.js
```

**Package Desktop & Mobile Installers:**

```bash
npm run dist          # Windows x64 NSIS installer (supports native Windows & WSL)
npm run dist:mac      # macOS Universal DMG & ZIP
npm run dist:linux    # Linux x64 AppImage & DEB
npm run dist:android  # Android APK via Gradle
```

### HarmonyOS

HarmonyOS 2 to 4 can install the Android APK. HarmonyOS NEXT (5 and later) needs the
native project in `harmony/`, which shows the web app in ArkWeb. It is not built by CI:
the HarmonyOS SDK and signing need a Huawei developer account.

> **Untested.** The `harmony/` project has not yet been built or run on a HarmonyOS device.
> Treat it as a starting point and expect to fix build or runtime problems.

1. Install [DevEco Studio](https://developer.huawei.com/consumer/en/deveco-studio/).
2. Copy the web app into the project: `npm run harmony:web`. Run it again after each change to `src/`.
3. Open the `harmony/` folder in DevEco Studio and let it sync.
4. For a test build, sign in under **File > Project Structure > Signing Configs** and turn on
   automatic signing. Then run the app on a device or the emulator.
5. For AppGallery, request a release certificate and profile in AppGallery Connect, add them
   to the signing config, and build the `.app` with **Build > Build Hap(s)/APP(s) > Build APP(s)**.

The wrapper serves the files from `https://app.patternstudio.local/` and saves exports
through the system save dialog (`NativeBridge.saveFile`, the same bridge the Android app uses).

---

## Keyboard & Canvas Shortcuts

| Shortcut / Action | Context | Description |
| :--- | :--- | :--- |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` | Vector Seamless, Marbling | Undo / Redo recent edits |
| `Ctrl/Cmd + C` / `Ctrl/Cmd + V` | Vector Seamless, Trace | Copy/paste live `SVG` vectors with **Inkscape** & **Affinity Designer**; paste bitmaps in Trace |
| `Ctrl/Cmd + G` / `Ctrl/Cmd + Shift + G` | Vector Seamless | Group selected shapes / Ungroup or split a pasted multi-element SVG |
| `Shift / Ctrl + Click` | Vector Seamless | Multi-select objects on canvas or in *Object Layers* for Align & Boolean ops |
| `Shift + Drag` | Vector Seamless | Proportional resize; snap rotation and gradient handles to `15°` increments |
| `Enter` / `Double-Click` / `Esc` | Pen & Node Edit | Finish open straight-line path (`Enter` / `Double-Click`); delete node (`Double-Click`); exit (`Esc`) |
| `Mouse Wheel` / `Drag` | Preview & Split Panes | Zoom toward cursor (up to `2000%` in converters) and pan across tiled pattern sheets |

---

## Project Structure

```text
pattern-studio/
├── main.js                  # Electron main process, app:// protocol, CSP & native OS SVG clipboard
├── preload.js               # Context-isolated clipboard bridge
├── clipboard-svg.js         # Cross-platform Inkscape / Affinity / macOS UTI SVG clipboard parser
├── src/
│   ├── index.html           # Studio shell, top global bar, left navigation rail & element library
│   ├── shell.js / shell.css # Module router, file drop dispatcher, theme/language/CMYK hub
│   ├── shared/              # Studio bridge, CMYK gamut math, gradient editor, Bézier geometry, SVG sanitizer
│   └── modules/             # kaleidoscope, marbling, trace (WASM), rasterize, seamless, vector
├── android/                 # Native Android WebView wrapper & file-export bridge
├── harmony/                 # HarmonyOS NEXT (ArkTS + ArkWeb) wrapper, built with DevEco Studio
└── test/                    # Node unit tests & full Electron E2E verification suite
```

## License

Pattern Studio is free and open-source software, licensed under the
**GNU Affero General Public License v3.0 or later** (`AGPL-3.0-or-later`).
See [LICENSE](LICENSE) for the full text.

- You may use, study, change and share this software, including for commercial purposes.
- If you distribute the software or a changed version, you must release the full
  corresponding source code under the same license.
- If you make a changed version available to users over a network (for example as a
  web service), you must also offer them the corresponding source code.
- **Your artwork belongs to you.** The license covers the software only, not the
  patterns, images or SVGs you create with Pattern Studio.

**Names and logo.** Under Section 7(e) of the AGPL-3.0, this license does not grant
permission to use the names **"Pattern Studio"** or **"纹样工坊"**, or the project logo,
to brand or endorse changed versions. If you publish a fork, please also give it its own
app ID (not `org.patternstudio.app`), so users can tell it apart from this project.

**Third-party notices.** Bundled third-party components keep their own licenses:
polygon-clipping, splaytree, Tailwind CSS and Electron (MIT), tslib helpers inside
polygon-clipping (Apache-2.0), and the Go runtime in the trace engine (BSD-3-Clause).
Their copyright notices and license texts are in
[`src/THIRD_PARTY_NOTICES.txt`](src/THIRD_PARTY_NOTICES.txt), which ships with every build.

---

## 纹样工坊（中文简介）

**纹样工坊（Pattern Studio）** 是一款 **100% 本地离线运行** 的跨平台纹样设计与无缝拼贴工具套件（支持 Windows、macOS、Linux 与 Android），内置中英双语界面、深浅双色主题与印刷级 CMYK 安全色校样：

1. **浮水染纸工坊（Marbling）**：实时模拟水面滴墨、针挑、排梳往返拉花与漩涡流体物理，所有水波纹均记录为**纯矢量 SVG 多边形路径**，支持一键镜像送入无缝工坊。
2. **万花魔镜（Kaleidoscope）**：内置三镜 60°、双镜 V 型、四镜正方等 **8 种光学镜腔** 及敦煌宝花、唐三彩、青花瓷、仿玉等传统色系；支持将你自己的原创矢量图形加入共享元素库参与光学碰撞，并直接导出可无限平铺的六边形/方块重复单元 SVG。
3. **位图转矢量 & 矢量转位图**：内置本地 WebAssembly 矢量化引擎（支持彩色分层、线稿中线描边追踪、黑白剪影），以及最高 `8192 px` 透明背景印刷安全色 PNG 渲染。
4. **位图无缝纹理 & 矢量无缝纹理**：涵盖正方形、长方形、菱形、斜方形、正六边形、三角形 **6 大几何选框**；支持图形跨边界实时镜像预览、贝塞尔节点编辑、多色标渐变、布尔运算、实时 CMYK 总墨量（`TIC ≤ 300%`）检测，以及与 **Inkscape / Affinity Designer** 直接 `Ctrl+C / Ctrl+V` 无损复制粘贴 SVG 矢量图形。

### 许可协议

纹样工坊（Pattern Studio）是自由开源软件，采用 **GNU Affero 通用公共许可证第 3 版或更高版本（AGPL-3.0-or-later）**。完整协议文本见 [LICENSE](LICENSE)。

- 你可以自由使用、研究、修改和分享本软件（包括商业用途）。
- 分发本软件或其修改版时，必须以同一许可证公开全部对应的源代码。
- 通过网络（如网站或在线服务）向他人提供修改版时，也必须向其提供对应的源代码。
- **作品归你所有。** 本许可协议只约束软件本身，不约束你用纹样工坊创作的纹样、图片或 SVG。

**名称与图标：** 根据 AGPL-3.0 第 7(e) 条，本许可证不授予将 **“纹样工坊”**、**“Pattern Studio”** 名称或项目图标用于修改版品牌标识或背书的权利。如果你发布修改版，也请使用自己的应用 ID（不要用 `org.patternstudio.app`），以便用户区分。

**第三方组件：** 内置的第三方组件保留各自的许可证：polygon-clipping、splaytree、Tailwind CSS 和 Electron（MIT），polygon-clipping 内的 tslib 辅助代码（Apache-2.0），以及矢量化引擎中的 Go 运行时（BSD-3-Clause）。版权声明和协议全文见 [`src/THIRD_PARTY_NOTICES.txt`](src/THIRD_PARTY_NOTICES.txt)，该文件随所有安装包一同分发。
