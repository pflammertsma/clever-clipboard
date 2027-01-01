# Agents Guide - Clever Clipboard Repository

This file contains contextual instructions and stylistic guidelines for LLMs and AI Agents maintaining this codebase.

## 🏗️ Architecture & Stack

- **Tech**: Vanilla HTML, CSS, JavaScript (no Tailwind or modern web-framework compilers unless user-explicit).
- **Design system tokens** in `:root` of `popup/popup.css`.
- **File clips**: file contents live in IndexedDB (`filestore.js`, shared by the popup and the service worker); the history entry in `chrome.storage.local` only holds the name, size, MIME type and content hash. Files copied together form one entry whose `files` array lists each of them; use `getClipFiles()` rather than reading either shape directly. A copied folder is expanded into its files: each gets a `path`, and the entry gets a `folder` name if the folder was copied on its own. Files are captured from paste events in the popup only, never in the offscreen document.
- **Clipboard reads**: `execCommand('paste')` blocks the main thread, which the popup and the offscreen document share. Always go through `timedPaste()` and report the duration, so that slow reads are backed off, and never read automatically before the history is shown.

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

### 5. History List Updates
`renderHistory()` keeps the cards that are already shown and animates only the ones that were added or removed. Always go through it instead of changing `#historyList` directly. A card that is animating out stays in the DOM briefly and is marked `inert`.
