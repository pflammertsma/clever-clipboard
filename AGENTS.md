# Agents Guide - Clever Clipboard Repository

This file contains contextual instructions and stylistic guidelines for LLMs and AI Agents maintaining this codebase.

## 🏗️ Architecture & Stack

- **Tech**: Vanilla HTML, CSS, JavaScript (no Tailwind or modern web-framework compilers unless user-explicit).
- **Design system tokens** in `:root` of `popup/popup.css`.

## 📐 Display Guidelines

### 1. Viewport Architecture
The `.app-container` has finite dimensions of `height: 480px` and serves as setting `overflow-y: auto`. This places the scrollbar along the *very window edge* of the extension. It overrides direct history container scrolling.

### 2. Sticky Glass Header Pattern
The elements in the popup `<header>` stick at `top: 0` using backdrop-filters. History items slide behind this pane during scrolling. Keep backgrounds and z-indexes opaque for smooth visual transitions.

### 3. Image Sizing & Resampling
If you modify image files (such as `.png` files in `/assets`), use Mac native `sips` on local terminals to auto-resample safely without corrupting image encoding. Example:
```bash
sips -z height width input.png --out output.png
```
Check `manifest.json` for proper size paths before running terminal scripts!

### 4. Direct View Edits
When making edits, do not bundle unrelated styles in `.css` if components share global parameters. Use standard semantic HTML tag rules elements.
