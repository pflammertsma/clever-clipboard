let lastKnownText = '';
let lastKnownImageHash = '';

// contenteditable div hack to intercept both text AND images
const pasteTarget = document.createElement('div');

pasteTarget.contentEditable = 'true';
pasteTarget.style.position = 'absolute';
pasteTarget.style.left = '-9999px';
document.body.appendChild(pasteTarget);

pasteTarget.addEventListener('paste', (e) => {
  // Prevent actually populating the div—we read manually
  e.preventDefault();
  const items = e.clipboardData.items;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    // Image Reading Logic
    if (item.type.indexOf('image') !== -1) {
      const file = item.getAsFile();
      const reader = new FileReader();

      reader.onload = (event) => {
        const fullResBase64 = event.target.result;

        // Simple hash to avoid spamming duplicate images
        const hash = getHash(fullResBase64);
        if (hash === lastKnownImageHash) return;
        lastKnownImageHash = hash;

        createThumbnail(fullResBase64, (thumbBase64) => {
          console.log('[Offscreen] New image clip intercepted');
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
    // Text Reading Logic
    else if (item.type === 'text/plain') {
      item.getAsString((text) => {
        if (text && text !== lastKnownText) {
          lastKnownText = text;
          console.log('[Offscreen] New text clip intercepted');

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
  try {
    pasteTarget.focus();
    document.execCommand('paste');
  } catch (err) {
    console.error('[Offscreen] Error with paste execution:', err);
  }
}, 5000);


