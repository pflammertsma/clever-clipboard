# Clever Clipboard

A smart and practical clipboard manager for Google Chrome. It provides a sleek, modern UI for viewing and managing your clipboard history locally.

## Features

- 📋 **Clipboard History Management**: Syncs text and image clips into local Chrome storage with limits of 50 items.
- 📎 **File Attachments**: Copy a file in Finder or Explorer, then press Cmd/Ctrl+V in the popup (or just open it) to save it. Clicking the file inserts it into the active page as an attachment. Files copied together are kept as one item: clicking it inserts them all at once, and "Show files" lets you insert just one of them. Files are limited to 25 MB each and are stored locally in IndexedDB.
- 🚀 **Standard Site Injection**: Clicking an item contextually injects it into text fields, contenteditable divs, or textareas using active element fallbacks.
- 🔍 **Search Engine**: Click the search button in the popup header to filter through your history clips by text or tags like 'image' instantly.
- ⏱️ **Privacy & Expiry Duration Triggers**: Uses chrome alarms to auto-purge stale clips autonomously after a given timeframe (5m, 15m, 30m, 60m).
- 🔁 **Copy Back**: The copy button puts a text or image clip back on the system clipboard, for sites where inserting isn't possible (for example where an organization's browser policy blocks extensions).
- 🛡️ **Safe Policy Edge Case Handling**: Gracefully handle system pages (`chrome://`, `edge://`) without throwing unhandled script runtime errors.
- 🚦 **Automatic Background Sync**: Automatically captures items you copy to your system clipboard even when the extension is closed.

## File attachments

A copied folder is saved as one item holding the files inside it, including those in subfolders, up to 200 files and 100 MB. Inserting it attaches the files without their folder structure, because a page can't be handed a folder this way.

Chrome only exposes copied files through paste events, so files are captured in the popup rather than in the background. Capture on popup open relies on a programmatic paste and may not work everywhere; pressing Cmd/Ctrl+V in the popup always works.

Reading the clipboard blocks the popup until the system responds. After a slow read, background checks become less frequent and the popup stops reading automatically; click the sync button, or press Cmd/Ctrl+V for files, to read the clipboard anyway.

Inserting a file tries three methods in order and stops at the first one the page accepts:

1. A synthetic paste event on the focused editor.
2. A synthetic drag-and-drop onto the editor.
3. Filling the page's own file input.

When inserting several files, only file inputs that allow multiple files are used. A page that accepts a paste or drop may still keep only the first file; the extension can't detect that.

Pages that ignore scripted events, or that keep their file input inside a shadow root, will not accept the file.

## Installation

1. Clone this repository locally.
2. Open Chrome browser and go to `chrome://extensions`.
3. Turn on **Developer Mode** in the top right.
4. Click **Load Unpacked** and select this directory.
