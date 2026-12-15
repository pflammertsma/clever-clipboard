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


// Run at fixed interval to preserve browser focus and CPU overhead
setInterval(() => {
  if (CURRENT_MODE === MODES.DISABLED) return; // Skip if disabled in code toggles!

  try {
    pasteTarget.focus();
    document.execCommand('paste');
    chrome.runtime.sendMessage({ type: 'HEARTBEAT' });

  } catch (err) {
    console.error('[Offscreen] Error with paste execution:', err);
  }
}, 5000);
