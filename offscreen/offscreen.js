let lastKnownText = '';
let lastKnownImageHash = '';

const MODES = {
  ALL: 'all',             // Unsupported: Reading image contents causes the browser to crash!
  TEXT_ONLY: 'text_only', // Only intercept text-based clips
  DISABLED: 'disabled'    // Completely disable hidden offscreen polling
};

// Derive running mode from parent creation URL params
const urlParams = new URLSearchParams(window.location.search);
const CURRENT_MODE = urlParams.get('mode') || MODES.DISABLED;


// contenteditable div hack to intercept both text AND images
const pasteTarget = document.createElement('div');


pasteTarget.contentEditable = 'true';
pasteTarget.style.position = 'absolute';
pasteTarget.style.left = '-9999px';
document.body.appendChild(pasteTarget);

pasteTarget.addEventListener('paste', (e) => {
  e.preventDefault();

  if (CURRENT_MODE === MODES.DISABLED) return;

  // A file copied in the OS file manager also carries its name as text.
  // Files are captured by the popup, so don't record that name as a text clip.
  if (hasCopiedFiles(e.clipboardData)) return;

  // Use faster, sandboxed TEXT_ONLY retrieval if requested
  if (CURRENT_MODE === MODES.TEXT_ONLY) {
    const text = e.clipboardData.getData('text/plain');
    if (text && text !== lastKnownText) {
      lastKnownText = text;
      console.log('[Offscreen] New text clip intercepted via getData()');

      const hash = getHash(text);
      chrome.runtime.sendMessage({
        type: 'NEW_CLIP',
        contentType: 'text',
        content: text,
        hash: hash
      });
    }
    return; // Do not touch binary attachments
  }

  // Fallback for ALL or mixed types which loop through items (causes browser crashes if images are heavy)
  const items = e.clipboardData.items;
  if (!items) return;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    if (item.type.indexOf('image') !== -1) {
      const file = item.getAsFile();
      const reader = new FileReader();

      reader.onload = (event) => {
        const fullResBase64 = event.target.result;
        const hash = getHash(fullResBase64);
        if (hash === lastKnownImageHash) return;
        lastKnownImageHash = hash;

        createThumbnail(fullResBase64, (thumbBase64) => {
          chrome.runtime.sendMessage({
            type: 'NEW_CLIP',
            contentType: 'image',
            content: thumbBase64,
            highRes: fullResBase64,
            hash: hash
          });
        });
      };
      reader.readAsDataURL(file);
    }
    else if (item.type === 'text/plain') {
      item.getAsString((text) => {
        if (text && text !== lastKnownText) {
          lastKnownText = text;

          const hash = getHash(text);
          chrome.runtime.sendMessage({
            type: 'NEW_CLIP',
            contentType: 'text',
            content: text,
            hash: hash
          });
        }
      });
    }
  }
});


// --- Polling ----------------------------------------------------------------
// A slow read freezes the popup too (see SLOW_CLIPBOARD_READ_MS), so polling
// backs off while reads are slow and pauses while the popup is open.

const POLL_INTERVAL_MS = 5000;
const SLOW_POLL_INTERVAL_MS = 60 * 1000;
const MAX_POLL_INTERVAL_MS = 5 * 60 * 1000;

let pollInterval = POLL_INTERVAL_MS;
let pollTimer = null;
let openPopups = 0;

const schedulePoll = () => {
  clearTimeout(pollTimer);
  if (CURRENT_MODE === MODES.DISABLED || openPopups > 0) return;
  pollTimer = setTimeout(pollClipboard, pollInterval);
};

// Each slow read in a row doubles the wait; a fast one restores the normal pace
const updatePollInterval = (readMs) => {
  if (readMs < SLOW_CLIPBOARD_READ_MS) {
    pollInterval = POLL_INTERVAL_MS;
  } else {
    pollInterval = Math.min(Math.max(pollInterval * 2, SLOW_POLL_INTERVAL_MS), MAX_POLL_INTERVAL_MS);
  }
};

const pollClipboard = () => {
  try {
    pasteTarget.focus();
    const readMs = timedPaste();
    updatePollInterval(readMs);
    chrome.runtime.sendMessage({ type: 'HEARTBEAT', readMs });
  } catch (err) {
    console.error('[Offscreen] Error with paste execution:', err);
  }
  schedulePoll();
};

// The popup holds a port open for as long as it is shown, and reports how long
// its own reads took.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'popup') return;
  openPopups++;
  clearTimeout(pollTimer);
  port.onMessage.addListener(({ readMs }) => updatePollInterval(readMs));
  port.onDisconnect.addListener(() => {
    openPopups--;
    schedulePoll();
  });
});

schedulePoll();
