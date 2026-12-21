# prin

Fast, minimal, in-place screen capture and annotation tool for **Windows** and **macOS** — built with Tauri 2, React 19, and Konva.

![prin marking two areas of a dashboard with focus and numbered notes](banner-prin.png)

## Overview

`prin` is designed around a single goal: get from pressing a shortcut to having an annotated screenshot on your clipboard in as few milliseconds and keystrokes as possible.

- **Instant invocation**: A pre-warmed overlay window and reusable GPU/desktop capture pipeline keep the transition from shortcut press to region selection near-instant.
- **In-place editing**: Select a region on any monitor and annotate directly over the frozen screen — no separate editor window, no context switch.
- **Non-destructive vector annotations**: Every shape, stroke, text block, step counter, and blur region remains editable, movable, and resizable until you copy or save.
- **Zero background footprint**: `prin` stores no screenshot gallery or persistent history. As soon as you copy, save, or cancel, all image buffers and canvas layers are released.
- **Bilingual UI**: Full support for **English (`en`)** and **Brazilian Portuguese (`pt-BR`)**, with automatic OS locale detection and instant switching in Settings.

## Features

- **Annotation Tools**:
  - **Mark and annotate (`C`, active by default)**: Drag over something or circle it freehand, then just type. The label wraps and places itself next to the mark, avoiding other notes and the content underneath, and connects with a line when it has to sit further away. Text uses the full width of the capture when it can, scales with large captures so AI models can still read it, and several notes are numbered on both mark and label. If the capture has no space left, a blank margin is added around it. Click a label to reword it; drag it with the select tool to place it by hand.
  - **Select (`V`)**: Move, resize, rotate, duplicate, or restyle any existing annotation.
  - **Rectangle (`R`)** & **Ellipse (`O`)**: Crisp vector shapes with adjustable stroke width, corner radius, and dashed or solid outlines.
  - **Arrow (`A`)** & **Line (`L`)**: Clean directional pointers and lines.
  - **Focus (`F`)**: Dims everything outside the focused shapes. Works with rectangles, ellipses, notes, and freehand drawings that close an area, with any number of focuses at once.
  - **Pen (`P`)**: Freehand drawing with smooth stroke rendering; selection handles stay hidden while drawing and appear only after releasing the pointer.
  - **Text (`T`)**: In-place multi-line text editor with customizable font size and color.
  - **Step Counter (`N`)**: Auto-incrementing numbered badges (`1`, `2`, `3`…) for step-by-step guides.
  - **Blur / Pixelate (`B`)**: True pixel redaction that filters the underlying capture data with adjustable intensity.
- **Live Region Reframing**: Eight resize handles around the active selection let you expand or crop the captured area at any time without losing existing annotations.
- **Multi-Monitor & HiDPI / Retina Ready**: Captures across all connected displays in physical pixels (including negative monitor coordinates) and renders annotations at native display resolution.

## Architecture

**Rust handles operating system integration and capture; React + Konva handle the interactive canvas.**

```text
src-tauri/src/
  capture.rs        Multi-monitor capture and virtual-desktop composition
  dxgi_capture.rs   Reusable DXGI Desktop Duplication session (Windows fullscreen/GPU)
  lib.rs            Window orchestration, global shortcut, system tray, and IPC handoff

src/
  types/            Domain model (annotations, styles, tools)
  store/            Scene state and undo/redo history (Zustand)
  i18n/             English (en) and Brazilian Portuguese (pt-BR) localization
  components/
    canvas/         Konva stage, vector shapes, pixel blur, in-place text editor
    notes/          Self-placing note labels and their inline editor
    panels/         Floating toolbar and style panel
    controls/       Popover, color, number, toggle, and switch controls
    home/           Launcher illustration and shortcut keys
    overlay/        Post-selection region resize handles
  windows/          Launcher, settings, and fullscreen capture overlay
  lib/              Region crop, export pipeline, note layout, and shortcut formatting
```

### Two Windows, One Bundle

| Window    | Role                                                       |
| --------- | ---------------------------------------------------------- |
| `main`    | Launcher and settings window; resides quietly in the tray  |
| `overlay` | Fullscreen region selection, in-place annotation, and export |

Both windows share a single Vite entry point, routed via the `?window=` query parameter.

### Capture & Lifecycle Pipeline

```text
idle  ──drag──▸  selecting  ──release──▸  annotating
                                               │
                                 copy/save ────┴──▸ hides & frees memory
```

1. **Capture**:
   - **Windows**: Uses a fast GDI capture path for desktop windows and automatically switches to **DXGI Desktop Duplication** when a fullscreen or GPU-exclusive application is active (with cached D3D11 device and staging textures).
   - **macOS**: Captures via native system APIs with automatic Retina (`scale_factor`) backing coordinate translation.
2. **Selection**: Dragging a region crops the full-desktop image into an in-memory canvas synchronously (`< 1ms`), entering annotation mode immediately on pointer release.
3. **Export & Cleanup**: Pressing `Enter` or `Ctrl+C` / `Cmd+C` snapshots the composited stage, immediately hides the overlay so you can return to work, writes the PNG to the system clipboard, and frees all decoded blobs and canvas backing stores.

## Global Shortcut

By default, `prin` registers the first available shortcut from `Ctrl+Shift+X`, `Ctrl+Shift+P`, or `Alt+Shift+S` (and `Cmd+Shift+X` on macOS). You can record any custom key combination in **Settings**.

## Keyboard Shortcuts (During Capture)

| Key | Action |
| --- | ------ |
| `C` `V` `R` `O` `A` `L` `P` `T` `N` `B` | Select tool (Mark and annotate, Select, Rectangle, Ellipse, Arrow, Line, Pen, Text, Counter, Blur) |
| `F` | Toggle focus |
| `Enter` | Deselect active annotation, or copy capture and close when nothing is selected |
| `Ctrl+C` / `Cmd+C` | Copy capture to clipboard and close |
| `Ctrl+S` / `Cmd+S` | Save capture as PNG and close |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo |
| `Ctrl+D` / `Cmd+D` | Duplicate selected annotation |
| `Ctrl+A` / `Cmd+A` | Select all annotations |
| `Delete` / `Backspace` | Delete selected annotation |
| `Esc` | Clear active selection; press again to cancel capture |

## Development

```bash
pnpm install
pnpm tauri dev     # Start in development mode
pnpm test          # Run unit tests (Vitest)
pnpm tauri build   # Build production installer (.exe / .msi on Windows, .dmg on macOS)
```

### Requirements
- **Node.js** 18+ and **pnpm**
- **Rust** stable toolchain
- **Windows**: MSVC Build Tools (C++ workload) and WebView2 Runtime
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)

### macOS release signing

macOS builds use an ad-hoc code signature (`signingIdentity: "-"`) and do not require Apple Developer credentials. This signs the complete app bundle so Gatekeeper does not mistake it for a damaged app. Since the app is not notarized, macOS may still show an unidentified developer warning; users can open it with **Control-click → Open** or allow it in **System Settings → Privacy & Security**.

## License

MIT
