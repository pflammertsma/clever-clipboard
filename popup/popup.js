
// Helper to escape HTML to prevent injection
const escapeHtml = (text) => {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
};

// Show a short message in the header status badge
const showStatus = (text, kind = 'error') => {
  const statusBadge = document.getElementById('statusBadge');
  if (!statusBadge) return;
  statusBadge.textContent = text;
  statusBadge.className = `status-badge ${kind}`;
  statusBadge.style.display = 'inline-block';
};

// Hide the status badge if it still shows the given message
const hideStatus = (text) => {
  const statusBadge = document.getElementById('statusBadge');
  if (statusBadge && statusBadge.textContent === text) statusBadge.style.display = 'none';
};

// Toggle loading state of the sync button
const setIsLoading = (isLoading) => {
  const syncBtn = document.getElementById('manualSyncBtn');
  if (!syncBtn) return;
  
  if (isLoading) {
    syncBtn.classList.add('loading');
  } else {
    syncBtn.classList.remove('loading');
  }
};

// True while clipboard reads are being retried. Kept outside the DOM so the
// placeholder card survives the list being re-rendered.
let isWaitingForClipboard = false;

// Loading card shown at the top of the list, where the new clip will land.
// It is deliberately not a .history-item, so search and clicks ignore it.
const createPlaceholderCard = () => {
  const card = document.createElement('div');
  card.className = 'placeholder-item glass';
  card.setAttribute('role', 'status');
  card.innerHTML = `
    <div class="item-content">
      <span class="skeleton skeleton-line"></span>
      <span class="skeleton skeleton-line short"></span>
      <span class="time">Waiting for clipboard…</span>
    </div>
    <div class="placeholder-actions">
      <span class="skeleton skeleton-icon"></span>
      <span class="skeleton skeleton-icon"></span>
    </div>
  `;
  return card;
};

// Show or remove the placeholder card, leaving the other items as they are
const setWaitingForClipboard = (isWaiting) => {
  if (isWaiting === isWaitingForClipboard) return;
  isWaitingForClipboard = isWaiting;
  renderHistory(renderedHistory);
};

const createEmptyState = () => {
  const card = document.createElement('div');
  card.className = 'empty-state glass';
  card.style.cssText = 'padding: 20px; text-align: center; color: #94a3b8; border-radius: 12px;';
  card.innerHTML = `
    <p style="margin-bottom: 8px;">No items in history.</p>
    <span style="font-size: 12px;">Copied text or images will appear here. To add a copied file, press Cmd/Ctrl+V in this popup. Clips are only stored locally and expire based on your settings.</span>`;
  return card;
};

// --- List animations --------------------------------------------------------

const LIST_ANIMATION = { duration: 140, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// A card that takes up no space. The negative margin cancels the list's gap.
const getCollapsedFrame = (historyList) => ({
  height: '0px',
  marginBottom: `-${getComputedStyle(historyList).rowGap}`,
  paddingTop: '0px',
  paddingBottom: '0px',
  borderTopWidth: '0px',
  borderBottomWidth: '0px',
  opacity: 0,
  overflow: 'hidden'
});

// Animate from the given frame to the card's natural size, which may still be
// changing while a thumbnail loads (see interpolate-size in popup.css)
const animateCardIn = (card, fromFrame) => {
  if (prefersReducedMotion.matches) return;
  card.animate([fromFrame, { overflow: 'hidden' }], LIST_ANIMATION);
};

// Collapse a card, then remove it. It is inert meanwhile, so it can't be clicked.
const animateCardOut = (card, historyList) => {
  if (prefersReducedMotion.matches || card.offsetHeight === 0) {
    card.remove();
    return;
  }

  // Start from the current look, as the card may still be animating in
  const { height, marginBottom, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth, opacity } = getComputedStyle(card);
  const fromFrame = { height, marginBottom, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth, opacity, overflow: 'hidden' };
  card.getAnimations().forEach(animation => animation.cancel());
  card.inert = true;
  card.animate([fromFrame, getCollapsedFrame(historyList)], { ...LIST_ANIMATION, fill: 'forwards' })
    .onfinish = () => card.remove();
};

// --- History list -----------------------------------------------------------

let renderedHistory = [];
let renderedCards = null; // Card elements by key, or null before the first render

// Render history list from array. Cards that are already shown are kept, so only
// the ones that were added or removed are animated.
const renderHistory = (history) => {
  const historyList = document.getElementById('historyList');
  if (!historyList) return;

  const isFirstRender = renderedCards === null;
  if (isFirstRender) historyList.replaceChildren(); // Drop the sample items
  const previousCards = renderedCards || new Map();
  const cards = new Map();
  const addedKeys = [];

  const addCard = (key, createCard) => {
    let uniqueKey = key;
    for (let n = 2; cards.has(uniqueKey); n++) uniqueKey = `${key}#${n}`;
    const existing = previousCards.get(uniqueKey);
    if (!existing) addedKeys.push(uniqueKey);
    const card = existing || createCard();
    cards.set(uniqueKey, card);
    return card;
  };

  if (isWaitingForClipboard) {
    addCard('placeholder', createPlaceholderCard);
  } else if (history.length === 0) {
    addCard('empty', createEmptyState);
  }
  history.forEach((item, index) => {
    const key = typeof item === 'object' ? `clip:${item.hash || item.content}:${item.timestamp}` : `text:${item}`;
    addCard(key, () => createHistoryCard(item)).setAttribute('data-id', index);
  });

  // Put the cards in order. Cards that are on their way out stay where they are.
  const removedCards = new Set();
  previousCards.forEach((card, key) => {
    if (!cards.has(key)) removedCards.add(card);
  });
  let next = historyList.firstElementChild;
  cards.forEach((card) => {
    while (next && (next.inert || removedCards.has(next))) next = next.nextElementSibling;
    if (next === card) {
      next = next.nextElementSibling;
    } else {
      historyList.insertBefore(card, next);
    }
  });

  renderedHistory = history;
  renderedCards = cards;
  applySearchFilter();

  // A clip that arrives as the wait ends takes over the placeholder's spot
  const firstKey = cards.keys().next().value;
  const placeholder = previousCards.get('placeholder');
  const takesOverPlaceholder = removedCards.has(placeholder) && firstKey !== 'empty' && addedKeys.includes(firstKey);
  const placeholderHeight = takesOverPlaceholder ? placeholder.offsetHeight : 0;
  if (takesOverPlaceholder) {
    removedCards.delete(placeholder);
    placeholder.remove();
  }

  removedCards.forEach(card => animateCardOut(card, historyList));

  addedKeys.forEach((key) => {
    let fromFrame = getCollapsedFrame(historyList);
    if (isFirstRender) {
      fromFrame = { opacity: 0, transform: 'translateY(16px) scale(0.98)' };
    } else if (takesOverPlaceholder && key === firstKey) {
      fromFrame = { height: `${placeholderHeight}px`, opacity: 0, overflow: 'hidden' };
    }
    animateCardIn(cards.get(key), fromFrame);
  });
};

// Hide the clips that don't match the search field
const applySearchFilter = () => {
  const term = document.getElementById('searchInput').value.toLowerCase();
  const items = document.querySelectorAll('#historyList .history-item');

  items.forEach(item => {
    const snippetEl = item.querySelector('.snippet');
    const fileNameEl = item.querySelector('.file-name');
    const isImage = !!item.querySelector('.thumbnail-img');
    let text = '';

    if (snippetEl) {
      text = snippetEl.textContent.toLowerCase();
    } else if (fileNameEl) {
      const groupNames = Array.from(item.querySelectorAll('.group-file-name'), el => el.textContent).join(' ');
      text = `${fileNameEl.textContent} ${groupNames} file attachment`.toLowerCase(); // Let users search for files by typing 'file'
    } else if (isImage) {
      text = 'image screenshot png jpg'; // Let users search for images by typing 'image'
    }

    if (text.includes(term)) {
      item.style.display = 'flex';
    } else {
      item.style.display = 'none';
    }
  });
};

// How a file is listed under its card: with its path, if it came from a folder,
// but without the folder name that is already the card's title
const getPathInClip = (item, file) => {
  const path = file.path || file.name;
  return item.folder && path.startsWith(`${item.folder}/`) ? path.slice(item.folder.length + 1) : path;
};

// Create the card for a single history entry
const createHistoryCard = (item) => {
  const isImage = typeof item === 'object' && item.type === 'image';
  const isFile = typeof item === 'object' && item.type === 'file';
  const content = typeof item === 'object' ? item.content : item;
  let displayContent = '';

  const timeString = (typeof item === 'object' && item.timestamp) ? new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent';

  if (isImage) {
    displayContent = `
      <div class="image-container" style="position: relative; width: 100%; border-radius: 12px; overflow: hidden; background: rgba(0,0,0,0.2);">
        <img src="${content}" class="thumbnail-img" style="width: 100%; height: auto; max-height: 180px; display: block; object-fit: contain;">
        <span class="time-overlay" style="position: absolute; bottom: 8px; left: 8px; background: rgba(15, 23, 42, 0.85); color: #f8fafc; padding: 4px 8px; border-radius: 6px; font-size: 11px; display: flex; align-items: center; gap: 4px; border: 1px solid rgba(255, 255, 255, 0.1);">
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          ${timeString}
        </span>
      </div>
    `;
  } else if (isFile) {
    const files = getClipFiles(item);
    const isGroup = files.length > 1;
    const title = item.folder || (isGroup ? `${files.length} files` : content);
    const details = [formatFileSize(item.size || 0), item.folder ? `${files.length} files` : (isGroup ? content : item.mime)].filter(Boolean).join(' · ');
    // Clicking the card inserts the whole group; the list offers single files
    const groupList = isGroup ? `
      <details class="file-group">
        <summary>Show files</summary>
        ${files.map((file, fileIndex) => `
          <button class="group-file" data-file-index="${fileIndex}" title="Insert only this file">
            <span class="group-file-name">${escapeHtml(getPathInClip(item, file))}</span>
            <span class="group-file-size">${formatFileSize(file.size || 0)}</span>
          </button>`).join('')}
      </details>` : '';
    displayContent = `
      <div class="file-clip">
        <svg class="file-icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          ${item.folder
            ? '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>'
            : '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline>'}
        </svg>
        <div class="file-meta">
          <p class="file-name">${escapeHtml(title)}</p>
          <span class="file-details">${escapeHtml(details)}</span>
        </div>
      </div>
      ${groupList}
    `;
  } else {
    displayContent = `<p class="snippet">${escapeHtml(content)}</p>`;
  }

  const itemDiv = document.createElement('div');
  itemDiv.className = 'history-item glass';
  itemDiv.setAttribute('data-type', isImage ? 'image' : (isFile ? 'file' : 'text'));
  if (typeof item === 'object' && item.hash) {
    itemDiv.setAttribute('data-hash', item.hash);
  }
  itemDiv.innerHTML = `
    <div class="item-content" style="flex: 1; overflow: hidden;">
      ${displayContent}
      ${!isImage ? `<span class="time" style="display: flex; align-items: center; gap: 4px;">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        ${timeString}
      </span>` : ''}
    </div>
    <div class="item-actions" style="display: flex; flex-direction: column; gap: 8px; padding-left: 12px; border-left: 1px solid rgba(255, 255, 255, 0.05);">
      <button class="action-btn copy" title="Copy">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
      </button>
      <button class="action-btn delete" title="Delete">
        <svg style="color: #ef4444;" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 6h18"></path>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
        </svg>
      </button>
    </div>
  `;

  return itemDiv;
};

// Process read clipboard text and save to storage
const processClipboardContent = (content, type = 'text', passedHash = null, bypassDeletions = false, highRes = null) => {
  if (!content || content.trim() === '') return;

  const contentHash = passedHash || getHash(content);

  addClipToStorage(type, content, contentHash, highRes, { bypassDeletions }, (success) => {
    if (success) {
      console.log('Clipboard auto-saved to extension storage');
      isWaitingForClipboard = false; // The render below swaps the placeholder for the new clip
      loadHistory(); // Reload history and render it
    } else {
      setWaitingForClipboard(false);
    }
    const syncBtn = document.getElementById('manualSyncBtn');
    if (syncBtn) syncBtn.classList.remove('loading');
  });

};

// --- Copied files ---------------------------------------------------------
// navigator.clipboard.read() does not expose files copied in the OS file
// manager, but a paste event does. Files are therefore captured from paste
// events: a real Cmd/Ctrl+V in the popup, or a programmatic paste into a
// hidden element when the popup opens.

let activeFileProbe = null;        // Hidden element used for a programmatic paste
let probeBypassDeletions = false;  // Whether the running probe may re-add deleted files
let lastPasteHadFiles = false;     // Set synchronously by the paste listener

const addClipAsync = (type, content, hash, options) => new Promise((resolve) => {
  addClipToStorage(type, content, hash, null, options, resolve);
});

const readEntryFile = (entry) => new Promise((resolve, reject) => entry.file(resolve, reject));

const readEntryBatch = (reader) => new Promise((resolve, reject) => reader.readEntries(resolve, reject));

// Files the operating system leaves in folders by itself
const OS_FOLDER_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

// Lists the copied files and folders. This has to run during the paste event, as
// the clipboard data can't be reached afterwards.
// Returns { file, directory } objects; directory is null for anything but a folder.
const getCopiedItems = (clipboardData) => Array.from(clipboardData.items)
  .filter(item => item.kind === 'file')
  .map((item) => {
    const entry = item.webkitGetAsEntry();
    return { file: item.getAsFile(), directory: entry && entry.isDirectory ? entry : null };
  })
  .filter(({ file, directory }) => file || directory);

// Collects every file in a folder, including its subfolders, as { file, path }.
// Nothing is read into memory yet, so a folder that is too large is cheap to
// reject. Throws an error with a `userMessage` when a limit is exceeded.
const listFolderFiles = async (directory) => {
  const found = [];
  let totalSize = 0;
  const reject = (userMessage) => {
    throw Object.assign(new Error(userMessage), { userMessage });
  };

  const walk = async (folder) => {
    const reader = folder.createReader();
    // Entries arrive in batches; an empty batch marks the end
    for (let batch = await readEntryBatch(reader); batch.length > 0; batch = await readEntryBatch(reader)) {
      for (const entry of batch) {
        if (entry.isDirectory) {
          await walk(entry);
          continue;
        }
        if (OS_FOLDER_FILES.has(entry.name)) continue;
        if (found.length >= MAX_FOLDER_FILES) {
          reject(`${directory.name} has too many files (max ${MAX_FOLDER_FILES})`);
        }

        const file = await readEntryFile(entry);
        totalSize += file.size;
        if (totalSize > MAX_FOLDER_BYTES) {
          reject(`${directory.name} is too large (max ${formatFileSize(MAX_FOLDER_BYTES)})`);
        }
        found.push({ file, path: entry.fullPath.replace(/^\//, '') });
      }
    }
  };

  await walk(directory);
  return found.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
};

// Save pasted files to the file store and add them to the history. The clipboard
// only ever holds the result of one copy, so all files in a paste were copied
// together and are kept as a single history entry. Folders are replaced by the
// files inside them. copiedItems: as returned by getCopiedItems()
const captureFiles = async (copiedItems, bypassDeletions) => {
  const files = []; // { file, path }, where path is only set inside a folder
  const stored = [];
  let problem = '';

  for (const { file, directory } of copiedItems) {
    if (!directory) {
      files.push({ file });
      continue;
    }
    try {
      const folderFiles = await listFolderFiles(directory);
      files.push(...folderFiles);
      if (folderFiles.length === 0) problem = `${directory.name} is empty`;
    } catch (err) {
      console.error('Failed to read copied folder:', directory.name, err);
      problem = err.userMessage || `Couldn't read folder ${directory.name}`;
    }
  }

  for (const { file, path } of files) {
    if (file.size > MAX_FILE_BYTES) {
      problem = `${file.name} is too large (max ${formatFileSize(MAX_FILE_BYTES)})`;
      continue;
    }

    try {
      const buffer = await file.arrayBuffer();
      const hash = await getFileHash(buffer);
      const mime = file.type || '';

      await putFileRecord({ hash, name: file.name, mime, size: file.size, buffer });
      stored.push({ hash, name: file.name, mime, size: file.size, ...(path ? { path } : {}) });
    } catch (err) {
      // Files that vanished since they were copied end up here
      console.error('Failed to read copied file:', file.name, err);
      problem = `Couldn't read ${file.name}`;
    }
  }

  let added = false;
  if (stored.length === 1) {
    const [{ hash, name, mime, size }] = stored;
    added = await addClipAsync('file', name, hash, { bypassDeletions, extra: { size, mime } });
  } else if (stored.length > 1) {
    const hash = await getFileGroupHash(stored.map(file => file.hash));
    const names = stored.map(file => file.name).join(', ');
    const size = stored.reduce((total, file) => total + file.size, 0);
    // A folder that was copied on its own gives the entry its name
    const folder = copiedItems.length === 1 && copiedItems[0].directory ? { folder: copiedItems[0].directory.name } : {};
    added = await addClipAsync('file', names, hash, { bypassDeletions, extra: { size, files: stored, ...folder } });
  }

  if (added) loadHistory();

  if (problem) {
    const partial = stored.length > 0;
    showStatus(partial ? `${stored.length} ${stored.length === 1 ? 'file' : 'files'} read. ${problem}` : problem, 'error');
  } else if (added) {
    showStatus(stored.length === 1 ? 'File saved' : `${stored.length} files saved`, 'success');
  }
};

document.addEventListener('paste', (e) => {
  const fromProbe = activeFileProbe !== null && e.target === activeFileProbe;

  if (hasCopiedFiles(e.clipboardData)) {
    e.preventDefault();
    e.stopPropagation();
    lastPasteHadFiles = true;
    hideStatus(STATUS_SLOW_CLIPBOARD);
    // A real Cmd/Ctrl+V is explicit, so it may bring back a deleted file
    const bypassDeletions = fromProbe ? probeBypassDeletions : true;
    captureFiles(getCopiedItems(e.clipboardData), bypassDeletions);
  } else if (fromProbe) {
    e.preventDefault(); // Never let text land in the hidden probe element
  }
}, true);

// Tells the offscreen document that the popup is open, so it pauses its reads
const popupPort = chrome.runtime.connect({ name: 'popup' });
popupPort.onDisconnect.addListener(() => void chrome.runtime.lastError); // Nobody listens when auto sync is off

// Remember how long a read blocked, for the next popup and the offscreen document
const recordClipboardRead = (readMs) => {
  hideStatus(STATUS_SLOW_CLIPBOARD);
  chrome.storage.local.set({ lastClipboardRead: { ms: readMs, time: Date.now() } });
  try {
    popupPort.postMessage({ readMs });
  } catch (err) {
    console.log('Offscreen document not reachable:', err);
  }
};

// Longer than the slowest background polling, which refreshes the record
const SLOW_READ_MEMORY_MS = 10 * 60 * 1000;
const STATUS_SLOW_CLIPBOARD = 'Clipboard is slow. Click sync to read it.';

const wasClipboardSlow = (lastRead) => !!lastRead && lastRead.ms >= SLOW_CLIPBOARD_READ_MS &&
  (Date.now() - lastRead.time) < SLOW_READ_MEMORY_MS;

// Programmatically paste into a hidden element to look for copied files.
// Returns true if the clipboard held files (they are saved asynchronously).
const probeClipboardForFiles = (bypassDeletions = false) => {
  const previouslyFocused = document.activeElement;
  const probe = document.createElement('div');
  probe.contentEditable = 'true';
  probe.style.position = 'absolute';
  probe.style.left = '-9999px';
  document.body.appendChild(probe);

  lastPasteHadFiles = false;
  activeFileProbe = probe;
  probeBypassDeletions = bypassDeletions;

  try {
    probe.focus();
    recordClipboardRead(timedPaste());
  } catch (err) {
    console.log('File probe paste failed:', err);
  } finally {
    activeFileProbe = null;
    probe.remove();
    if (previouslyFocused && previouslyFocused !== document.body && previouslyFocused.focus) {
      previouslyFocused.focus();
    }
  }

  return lastPasteHadFiles;
};

// --- Reading the system clipboard -------------------------------------------
// A read can fail while something else still holds the clipboard, such as an
// organization's clipboard check dialog. The read is therefore retried for a
// while before an error is shown. A check that ends in a block is respected:
// the retries simply run out and the error is shown.

const CLIPBOARD_RETRY_DELAYS_MS = [1000, 2000, 3000, 4000, 5000];
const STATUS_BLOCKED = 'Clipboard Read Blocked';
let clipboardSyncRun = 0; // Identifies the newest sync, so older ones stop quietly

// Resolves after the delay, or sooner once the popup regains focus (which is
// what happens when a dialog that covered it closes).
const waitForRetry = (ms) => new Promise((resolve) => {
  let timer = null;
  const finish = () => {
    clearTimeout(timer);
    window.removeEventListener('focus', onFocus);
    resolve();
  };
  const onFocus = () => {
    clearTimeout(timer);
    timer = setTimeout(finish, 200); // Let the clipboard settle first
  };
  timer = setTimeout(finish, ms);
  window.addEventListener('focus', onFocus);
});

const readBlobAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

// Reads the clipboard once. Resolves with 'saved' when content was handed to
// storage, 'empty' when there was nothing to save, or 'failed' when every
// read method failed.
const readClipboardOnce = async (bypassDeletions) => {
  const saveText = (text) => {
    if (!text || text.trim() === '') return 'empty';
    processClipboardContent(text, 'text', null, bypassDeletions);
    return 'saved';
  };

  try {
    const items = await navigator.clipboard.read();

    for (const item of items) {
      const imageType = item.types.find(t => t.startsWith('image/'));
      const textType = item.types.find(t => t === 'text/plain');

      if (imageType) {
        const highResBase64 = await readBlobAsDataUrl(await item.getType(imageType));
        const contentHash = getHash(highResBase64);

        createThumbnail(highResBase64, (compressedBase64) => {
          processClipboardContent(compressedBase64, 'image', contentHash, bypassDeletions, highResBase64);
        });
        return 'saved';
      }

      if (textType) {
        const blob = await item.getType(textType);
        return saveText(await blob.text());
      }
    }
    return 'empty';
  } catch (err) {
    console.log('Advanced read() failed, falling back to readText() or textarea fallback...', err);
  }

  try {
    return saveText(await navigator.clipboard.readText());
  } catch (txtErr) {
    console.log('Modern readText failed, trying textarea fallback:', txtErr);
  }

  try {
    const pasteArea = document.createElement('textarea');
    pasteArea.style.position = 'absolute';
    pasteArea.style.left = '-9999px';
    document.body.appendChild(pasteArea);
    pasteArea.focus();
    recordClipboardRead(timedPaste());
    const text = pasteArea.value;
    document.body.removeChild(pasteArea);

    return text ? saveText(text) : 'failed';
  } catch (fallbackErr) {
    console.error('All clipboard reads and fallbacks failed:', fallbackErr);
    return 'failed';
  }
};

// Check clipboard and sync with storage
const checkClipboardAndSync = async (bypassDeletions = false) => {
  const run = ++clipboardSyncRun;
  setIsLoading(true);

  // Clear a blocked message left by an earlier sync
  const clearBlockedStatus = () => hideStatus(STATUS_BLOCKED);

  if (!navigator.clipboard || !navigator.clipboard.read) {
    setIsLoading(false);
    showStatus('Sync Not Supported', 'error');
    console.log('Clipboard reading not supported');
    return;
  }

  for (let attempt = 0; ; attempt++) {
    const outcome = await readClipboardOnce(bypassDeletions);
    if (run !== clipboardSyncRun) return; // A newer sync took over

    if (outcome !== 'failed') {
      clearBlockedStatus();
      if (outcome === 'empty') {
        setIsLoading(false);
        setWaitingForClipboard(false);
      } // Otherwise processClipboardContent ends both once the clip is stored
      return;
    }

    if (attempt >= CLIPBOARD_RETRY_DELAYS_MS.length) break;

    console.log(`Clipboard read failed (attempt ${attempt + 1}), retrying...`);
    clearBlockedStatus();
    setWaitingForClipboard(true);
    await waitForRetry(CLIPBOARD_RETRY_DELAYS_MS[attempt]);
    if (run !== clipboardSyncRun) return;
  }

  setIsLoading(false);
  setWaitingForClipboard(false);
  showStatus(STATUS_BLOCKED, 'error');
};

// Load history from storage and render it, then call onRendered if given
const loadHistory = (onRendered) => {
  chrome.storage.local.get(['history', 'expirationTimeout'], (result) => {
    const history = result.history || [];
    const expirationTimeout = result.expirationTimeout || 15; // Minutes

    const now = Date.now();
    const timeoutMs = expirationTimeout * 60 * 1000;

    const expiredItems = history.filter(item => {
      if (typeof item === 'object' && item.timestamp) {
        const itemTime = new Date(item.timestamp).getTime();
        return (now - itemTime) >= timeoutMs;
      }
      return false;
    });

    const activeItems = history.filter(item => {
      if (typeof item === 'object' && item.timestamp) {
        const itemTime = new Date(item.timestamp).getTime();
        return (now - itemTime) < timeoutMs;
      }
      return true; // Keep if no timestamp
    });

    if (expiredItems.length > 0) {
      console.log(`Pruning ${expiredItems.length} expired items from history`);

      // Clean up high-res images from storage
      expiredItems.forEach(item => {
        if (item.type === 'image' && item.hash) {
          chrome.storage.local.remove(`image_${item.hash}`);
        }
      });

      chrome.storage.local.set({ history: activeItems });
    }

    // Drop stored files that no longer have a history entry
    sweepFileRecords(activeItems).catch(err => console.error('File sweep failed:', err));

    renderHistory(activeItems);
    if (onRendered) onRendered();
  });
};

// --- Inserting files into a page -------------------------------------------

// Injected into every frame to find the one that should receive the file.
// Returns 3 for a focused editor, 2 for any editor, 1 for a file input, 0 for none.
const probeAttachTarget = () => {
  const isEditable = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && ['text', 'search', 'url', 'email'].includes(el.type)));

  let active = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement;
  }

  if (isEditable(active)) return 3;
  if (document.querySelector('[contenteditable]:not([contenteditable="false"]), textarea')) return 2;
  if (document.querySelector('input[type="file"]')) return 1;
  return 0;
};

// Injected into the chosen frame once per file, before attachFilesInPage. Files
// are sent one at a time because a whole group could exceed the size limit of a
// single message. They wait in the extension's isolated world, which the page
// itself cannot see.
const stageFileInPage = (transferId, base64, name, mime) => {
  // Decoded by hand because a page's CSP can block fetch() of data: URLs
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const file = new File([bytes], name, { type: mime || 'application/octet-stream', lastModified: Date.now() });
  const staged = globalThis.cleverClipboardTransfer;
  if (staged && staged.id === transferId) {
    staged.files.push(file);
  } else {
    globalThis.cleverClipboardTransfer = { id: transferId, files: [file] };
  }
};

// Injected into the chosen frame once all files are staged. Tries, in order: a
// synthetic paste, a synthetic drag-and-drop, and filling the page's own file
// input. Returns the name of the method the page accepted, 'single-only' if the
// page only has an input for one file, or null if none applied.
const attachFilesInPage = (transferId, expectedCount) => {
  const staged = globalThis.cleverClipboardTransfer;
  delete globalThis.cleverClipboardTransfer;
  // Files go missing if the frame navigated while they were being sent
  if (!staged || staged.id !== transferId || staged.files.length !== expectedCount) return null;

  const files = staged.files;
  const makeTransfer = () => {
    const dataTransfer = new DataTransfer();
    files.forEach(file => dataTransfer.items.add(file));
    return dataTransfer;
  };

  const isEditable = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && ['text', 'search', 'url', 'email'].includes(el.type)));

  let target = document.activeElement;
  while (target && target.shadowRoot && target.shadowRoot.activeElement) {
    target = target.shadowRoot.activeElement;
  }
  if (!isEditable(target)) {
    target = document.querySelector('div[data-lexical-editor="true"]') ||
      document.querySelector('[contenteditable]:not([contenteditable="false"])') ||
      document.querySelector('textarea:not([style*="display: none"])');
  }

  if (target) {
    target.focus();

    // 1. Paste. Pages that take pasted attachments cancel the event.
    const pasteEvent = new ClipboardEvent('paste', {
      clipboardData: makeTransfer(),
      bubbles: true,
      cancelable: true,
      composed: true
    });
    if (!target.dispatchEvent(pasteEvent)) return 'paste';

    // 2. Drag and drop onto the editor.
    const rect = target.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const dataTransfer = makeTransfer();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, {
      dataTransfer,
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
      composed: true
    }));

    fire(target, 'dragenter');
    fire(target, 'dragover');
    // Some pages cover the editor with a drop zone once a drag starts
    const dropTarget = document.elementFromPoint(clientX, clientY) || target;
    if (dropTarget !== target) {
      fire(dropTarget, 'dragenter');
      fire(dropTarget, 'dragover');
    }
    if (!fire(dropTarget, 'drop')) return 'drop';
    fire(dropTarget, 'dragleave'); // Dismiss any drop zone that was shown
  }

  // 3. The page's own file input.
  const accepts = (input, { name, type }) => {
    const accept = (input.accept || '').trim().toLowerCase();
    if (!accept) return true;
    return accept.split(',').map(token => token.trim()).some((token) => {
      if (token.startsWith('.')) return name.toLowerCase().endsWith(token);
      if (token.endsWith('/*')) return type.toLowerCase().startsWith(token.slice(0, -1));
      return type.toLowerCase() === token;
    });
  };

  const suitable = (input) => !input.disabled && !input.webkitdirectory &&
    files.every(file => accepts(input, file));
  const usable = (input) => suitable(input) && (files.length === 1 || input.multiple);
  let fileInput = null;

  // Prefer the input closest to the editor, such as the one in the same composer
  for (let scope = target && target.parentElement; scope && !fileInput; scope = scope.parentElement) {
    fileInput = Array.from(scope.querySelectorAll('input[type="file"]')).find(usable) || null;
  }
  if (!fileInput) {
    fileInput = Array.from(document.querySelectorAll('input[type="file"]')).find(usable) || null;
  }

  if (fileInput) {
    fileInput.files = makeTransfer().files;
    fileInput.dispatchEvent(new Event('input', { bubbles: true }));
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    return 'input';
  }

  const hasSingleInput = Array.from(document.querySelectorAll('input[type="file"]')).some(suitable);
  return hasSingleInput ? 'single-only' : null;
};

const bufferToBase64 = (buffer) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.substring(reader.result.indexOf(',') + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(new Blob([buffer]));
});

// Insert stored files into the active tab as attachments, all in one go.
// files: entries as returned by getClipFiles()
const insertFilesIntoTab = async (tab, files) => {
  try {
    const records = await Promise.all(files.map(file => getFileRecord(file.hash)));
    if (records.length === 0 || records.some(record => !record)) {
      showStatus(files.length > 1 ? 'Some files are no longer available' : 'File no longer available', 'error');
      return;
    }

    // Find the frame first, so the files are sent to one frame only
    const probes = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: probeAttachTarget
    });
    const best = (probes || [])
      .filter(probe => probe.result > 0)
      .sort((a, b) => (b.result - a.result) || (a.frameId - b.frameId))[0];

    if (!best) {
      showStatus('No attachment field found', 'error');
      return;
    }

    const target = { tabId: tab.id, frameIds: [best.frameId] };
    const transferId = crypto.randomUUID();
    for (let i = 0; i < files.length; i++) {
      // The name comes from the history entry: files with identical contents
      // share one record, whichever name they were copied under
      await chrome.scripting.executeScript({
        target,
        func: stageFileInPage,
        args: [transferId, await bufferToBase64(records[i].buffer), files[i].name, files[i].mime || '']
      });
    }
    const results = await chrome.scripting.executeScript({
      target,
      func: attachFilesInPage,
      args: [transferId, files.length]
    });
    const method = results && results[0] && results[0].result;

    if (method === 'single-only') {
      showStatus('Page takes one file at a time', 'error');
    } else if (method) {
      console.log(`${files.length} file(s) handed to page via ${method}`);
      window.close();
    } else {
      showStatus(files.length > 1 ? 'Page did not accept the files' : 'Page did not accept the file', 'error');
    }
  } catch (err) {
    console.error('Failed to insert files:', err);
    showStatus(isBlockedByPolicy(err) ? STATUS_SITE_BLOCKED_FILE : 'Unsupported Page', 'error');
  }
};

// --- Sites that block extensions ---------------------------------------------
// An organization's browser policy can stop extensions from running scripts on
// certain sites. Inserting cannot work there, so the user is pointed to
// copying the clip and pasting it by hand instead.

const STATUS_SITE_BLOCKED = 'Site blocks extensions. Copy and paste instead.';
const STATUS_SITE_BLOCKED_FILE = "Site blocks extensions. Files can't be inserted.";

const isBlockedByPolicy = (err) => !!(err && err.message && err.message.includes('policy'));

// --- Copying clips back to the clipboard -------------------------------------

// Briefly swaps the copy button's icon for a green check mark
const flashCopied = (copyBtn) => {
  const originalSvg = copyBtn.innerHTML;
  copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-green-500"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  copyBtn.style.color = '#10b981';

  setTimeout(() => {
    copyBtn.innerHTML = originalSvg;
    copyBtn.style.color = '';
  }, 1500);
};

// Re-encodes an image data URL as PNG, the image format the clipboard accepts
const dataUrlToPngBlob = (dataUrl) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG encoding failed'));
    }, 'image/png');
  };
  img.onerror = () => reject(new Error('Image could not be decoded'));
  img.src = dataUrl;
});

// Full-resolution PNG for an image clip, falling back to its thumbnail
const getImageClipPng = (hash, thumbnailDataUrl) => new Promise((resolve, reject) => {
  if (!hash) {
    dataUrlToPngBlob(thumbnailDataUrl).then(resolve, reject);
    return;
  }
  chrome.storage.local.get([`image_${hash}`], (result) => {
    dataUrlToPngBlob(result[`image_${hash}`] || thumbnailDataUrl).then(resolve, reject);
  });
});

document.addEventListener('DOMContentLoaded', () => {
  console.log('Clever Clipboard Extension Popup Loaded');

  const searchInput = document.getElementById('searchInput');
  const historyList = document.getElementById('historyList');
  const clearBtn = document.getElementById('clearBtn');
  const statusBadge = document.getElementById('statusBadge');
  const manualSyncBtn = document.getElementById('manualSyncBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsDropdown = document.getElementById('settingsDropdown');
  const autoSyncToggle = document.getElementById('autoSyncToggle');
  const expirationTimeoutSelect = document.getElementById('expirationTimeout');

  if (settingsBtn) {
    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const current = settingsDropdown.style.display;
      settingsDropdown.style.display = current === 'flex' ? 'none' : 'flex';
    });

    document.addEventListener('click', (e) => {
      if (settingsDropdown && !settingsDropdown.contains(e.target) && e.target !== settingsBtn && !settingsBtn.contains(e.target)) {
        settingsDropdown.style.display = 'none';
      }
    });
  }

  if (statusBadge) {
    statusBadge.addEventListener('click', () => {
      if (statusBadge.textContent === STATUS_SLOW_CLIPBOARD) {
        manualSyncBtn.click(); // Reads files too, which the plain sync does not
        return;
      }
      checkClipboardAndSync();
    });
    statusBadge.style.cursor = 'pointer';
  }

  // Init UI from cache first. Reading the clipboard can block, so it has to wait
  // until the history has had time to appear.
  const historyShown = new Promise((resolve) => loadHistory(() => setTimeout(resolve, 150)));

  chrome.storage.local.get(['autoSync', 'expirationTimeout'], (result) => {
    let autoSync = result.autoSync !== false;
    let expirationTimeout = result.expirationTimeout || 15;

    if (autoSyncToggle) {
      autoSyncToggle.checked = autoSync;
      autoSyncToggle.addEventListener('change', (e) => {
        chrome.storage.local.set({ autoSync: e.target.checked });
      });
    }

    if (expirationTimeoutSelect) {
      expirationTimeoutSelect.value = expirationTimeout;
      expirationTimeoutSelect.addEventListener('change', (e) => {
        chrome.storage.local.set({ expirationTimeout: parseInt(e.target.value) });
      });
    }

    if (autoSync) {
      historyShown.then(() => {
        chrome.storage.local.get(['lastBackgroundSyncTime', 'offscreenMode', 'lastClipboardRead'], (timeResult) => {
          // A slow clipboard is only read when asked to, as reading freezes the popup
          if (wasClipboardSlow(timeResult.lastClipboardRead)) {
            console.log('[Popup] Clipboard was slow last time, skipping automatic read.');
            showStatus(STATUS_SLOW_CLIPBOARD, 'error');
            return;
          }

          const lastCheck = timeResult.lastBackgroundSyncTime || 0;
          const isAlive = (Date.now() - lastCheck) < 6000; // Check if last sync was ~ within 6 seconds
          const offscreenMode = timeResult.offscreenMode || 'text_only';

          const needsPopupRead = !isAlive || offscreenMode === 'text_only';

          // Copied files are only ever captured here, never by the offscreen document
          if (probeClipboardForFiles(false)) {
            console.log('[Popup] Copied file found on clipboard.');
          } else if (needsPopupRead) {
            console.log('[Popup] Offscreen dormant or text-only (needs image capture in popup).');
            checkClipboardAndSync();
          } else {
            console.log('[Popup] Offscreen alive for images—skipping popup read.');
          }
        });
      });
    }
  });

  if (manualSyncBtn) {
    manualSyncBtn.addEventListener('click', () => {
      // Bypass deleted hashes! Copied files take priority over their text form.
      if (!probeClipboardForFiles(true)) {
        checkClipboardAndSync(true);
      }
    });
  }

  const searchBtn = document.getElementById('searchBtn');
  const searchRow = document.getElementById('searchRow');
  const clearSearchBtn = document.getElementById('clearSearchBtn');

  // Show or hide the search field. Hiding it also clears the search, so the list
  // is never left filtered by a field that can't be seen.
  const setSearchOpen = (isOpen) => {
    searchRow.hidden = !isOpen;
    searchBtn.setAttribute('aria-expanded', String(isOpen));

    if (isOpen) {
      searchInput.focus();
    } else {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchBtn.focus();
    }
  };

  searchBtn.addEventListener('click', () => setSearchOpen(searchRow.hidden));

  const updateClearButton = () => {
    if (clearSearchBtn) {
      clearSearchBtn.style.display = searchInput.value.length > 0 ? 'flex' : 'none';
    }
  };

  // Search Filter Simulation
  searchInput.addEventListener('input', () => {
    applySearchFilter();
    updateClearButton();
  });

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.focus();
    });
  }

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // Prevent popup from closing
      setSearchOpen(false);
    }
  });

  // Handle item click (Insert or Copy)
  historyList.addEventListener('click', (e) => {
    const item = e.target.closest('.history-item');
    const copyBtn = e.target.closest('.copy');
    const deleteBtn = e.target.closest('.delete');

    if (!item) return;

    if (deleteBtn) {
      const index = parseInt(item.getAttribute('data-id'));
      chrome.storage.local.get(['history', 'deletedHashes'], (result) => {
        let history = result.history || [];
        let deletedHashes = result.deletedHashes || [];

        const deletedItem = history[index];
        if (deletedItem) {
          const content = typeof deletedItem === 'object' ? deletedItem.content : deletedItem;
          const isDeletedFile = typeof deletedItem === 'object' && deletedItem.type === 'file';
          // Files are identified by their content hash, not by their name
          const hash = isDeletedFile ? deletedItem.hash : getHash(content);
          if (!deletedHashes.includes(hash)) {
            deletedHashes.push(hash);
          }
        }

        history.splice(index, 1);

        // Another entry may hold the same file, on its own or in a group
        const liveHashes = new Set(history.flatMap(getClipFiles).map(file => file.hash));
        getClipFiles(deletedItem).filter(file => !liveHashes.has(file.hash)).forEach((file) => {
          deleteFileRecord(file.hash).catch(err => console.error('Failed to delete stored file:', err));
        });

        chrome.storage.local.set({ history, deletedHashes }, () => {
          renderHistory(history);
        });
      });
      return; // Stop any further actions
    }

    // Expanding or collapsing a group must not insert it
    if (e.target.closest('.file-group summary')) return;

    const snippetEl = item.querySelector('.snippet');
    const imgEl = item.querySelector('.thumbnail-img');

    const isFile = item.getAttribute('data-type') === 'file';

    if (!snippetEl && !imgEl && !isFile) return;

    const isImage = !!imgEl;
    const content = isImage ? imgEl.src : (snippetEl ? snippetEl.textContent : '');

    if (copyBtn) {
      if (isFile) {
        showStatus('Files can only be inserted, not copied', 'error');
        return;
      }

      if (isImage) {
        console.log('Copying image to clipboard');

        // The PNG is passed as a promise so the write starts within the click
        const pngBlob = getImageClipPng(item.getAttribute('data-hash'), content);
        navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]).then(() => {
          flashCopied(copyBtn);
        }).catch((err) => {
          console.error('Failed to copy image', err);
          showStatus("Couldn't copy image", 'error');
        });
        return;
      }

      console.log('Copying to clipboard:', content);

      flashCopied(copyBtn);

      navigator.clipboard.writeText(content).then(() => {
        console.log('Success');
      }).catch(err => {
        console.error('Failed to copy', err);
      });
    } else {
      // Whole item clicked: Insert into active tab!
      console.log('Inserting into active tab:', isImage ? 'Image' : (isFile ? 'File' : content));

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab || !activeTab.id) return;

        // Gracefully ignore system pages (chrome://, about:, etc.) to avoid throwing console errors
        if (activeTab.url && (activeTab.url.startsWith('chrome://') || activeTab.url.startsWith('about:') || activeTab.url.startsWith('edge://') || activeTab.url.startsWith('chrome-extension://'))) {
          const statusBadge = document.getElementById('statusBadge');
          if (statusBadge) {
            statusBadge.textContent = 'System Page Unsupported';
            statusBadge.className = 'status-badge error';
            statusBadge.style.display = 'inline-block';
          }
          console.log('Skipping injection on system page');
          return; // Early return to avoid throwing an unhandled error
        }

        const itemHash = item.getAttribute('data-hash');
        let contentToInject = content;

        if (isFile) {
          const singleFile = e.target.closest('.group-file');
          chrome.storage.local.get(['history'], (result) => {
            const clip = (result.history || []).find(entry => entry.type === 'file' && entry.hash === itemHash);
            const files = getClipFiles(clip);
            insertFilesIntoTab(activeTab, singleFile ? [files[Number(singleFile.dataset.fileIndex)]].filter(Boolean) : files);
          });
          return;
        }

        const doInject = () => {
          chrome.scripting.executeScript({
            target: { tabId: activeTab.id, allFrames: true },
            func: async (contentToInsert, isImageItem) => {
              let activeEl = document.activeElement;

              if (!activeEl || activeEl === document.body) {
                activeEl = document.querySelector('div[data-lexical-editor="true"]') ||
                  document.querySelector('div[contenteditable="true"]') ||
                  document.querySelector('textarea:not([style*="display: none"])') ||
                  document.querySelector('input[type="text"]');
              }

              if (!activeEl) return false;

              if (isImageItem) {
                const targetEl = (activeEl && activeEl.isContentEditable) ? activeEl : document.body;
                targetEl.focus();

                try {
                  const response = await fetch(contentToInsert);
                  const blob = await response.blob();
                  const file = new File([blob], 'screenshot.jpg', { type: 'image/jpeg' });
                  const dataTransfer = new DataTransfer();
                  dataTransfer.items.add(file);

                  const pasteEvent = new ClipboardEvent('paste', {
                    clipboardData: dataTransfer,
                    bubbles: true,
                    cancelable: true
                  });

                  targetEl.dispatchEvent(pasteEvent);
                  return true;
                } catch (err) {
                  console.error('Failed to simulate image paste:', err);
                  return document.execCommand('insertImage', false, contentToInsert); // Fallback
                }
              } else {
                if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable) {
                  activeEl.focus(); // Ensure it takes focus

                  if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') {
                    const start = activeEl.selectionStart;
                    const end = activeEl.selectionEnd;
                    const val = activeEl.value;

                    if (start !== undefined && end !== undefined) {
                      activeEl.value = val.substring(0, start) + contentToInsert + val.substring(end);
                      activeEl.selectionStart = activeEl.selectionEnd = start + contentToInsert.length;
                    } else {
                      activeEl.value += contentToInsert;
                    }
                  } else if (activeEl.isContentEditable) {
                    const dataTransfer = new DataTransfer();
                    dataTransfer.setData('text/plain', contentToInsert);

                    const event = new InputEvent('input', {
                      inputType: 'insertText',
                      data: contentToInsert,
                      dataTransfer: dataTransfer,
                      bubbles: true,
                      cancelable: true,
                    });

                    activeEl.dispatchEvent(event);

                    if (!activeEl.textContent.includes(contentToInsert)) {
                      document.execCommand('insertText', false, contentToInsert);
                    }
                  }

                  activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                  return true;
                } else {
                  return document.execCommand('insertText', false, contentToInsert);
                }
              }
            },
            args: [contentToInject, isImage]
          }).then((results) => {
            const success = results && results.some(r => r.result === true);

            if (success) {
              console.log('Insertion successful');
              window.close();
            } else {
              console.log('No text field modified');
              const statusBadge = document.getElementById('statusBadge');
              if (statusBadge) {
                statusBadge.textContent = 'No text field found';
                statusBadge.className = 'status-badge error';
                statusBadge.style.display = 'inline-block';
              }
            }
          }).catch((err) => {
            console.error('Failed to inject script:', err);
            const statusBadge = document.getElementById('statusBadge');
            if (statusBadge) {
              if (isBlockedByPolicy(err)) {
                statusBadge.textContent = STATUS_SITE_BLOCKED;
              } else {
                statusBadge.textContent = 'Unsupported Page';
              }
              statusBadge.className = 'status-badge error';
              statusBadge.style.display = 'inline-block';
            }
          });
        }; // End of doInject

        if (isImage && itemHash) {
          chrome.storage.local.get([`image_${itemHash}`], (result) => {
            contentToInject = result[`image_${itemHash}`] || content;
            doInject();
          });
        } else {
          doInject();
        }
      });
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (confirm('Are you sure you want to clear all history? This will permanently delete all stored clips and high-resolution images.')) {
        chrome.storage.local.get(null, (allData) => {
          const keysToDelete = [];
          Object.keys(allData).forEach(key => {
            if (key.startsWith('image_') || key === 'history') {
              keysToDelete.push(key);
            }
          });
          clearFileRecords().catch(err => console.error('Failed to clear stored files:', err));
          chrome.storage.local.remove(keysToDelete, () => {
            renderHistory([]);
            console.log('History and images cleared');
          });
        });
      }
    });
  }

});
