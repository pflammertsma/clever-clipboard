# Clever Clipboard

A smart and practical clipboard manager for Google Chrome. It provides a sleek, modern UI for viewing and managing your clipboard history locally.

## Features

- 📋 **Clipboard History Management**: Syncs text and image clips into local Chrome storage with limits of 50 items.
- 🚀 **Standard Site Injection**: Clicking an item contextually injects it into text fields, contenteditable divs, or textareas using active element fallbacks.
- 🔍 **Search Engine**: Filter through your history clips by text or tags like 'image' instantly.
- ⏱️ **Privacy & Expiry Duration Triggers**: Uses chrome alarms to auto-purge stale clips autonomously after a given timeframe (5m, 15m, 30m, 60m).
- 🛡️ **Safe Policy Edge Case Handling**: Gracefully handle system pages (`chrome://`, `edge://`) without throwing unhandled script runtime errors.
- 🚦 **Automatic Background Sync**: Automatically captures items you copy to your system clipboard even when the extension is closed.

## Installation

1. Clone this repository locally.
2. Open Chrome browser and go to `chrome://extensions`.
3. Turn on **Developer Mode** in the top right.
4. Click **Load Unpacked** and select this directory.
