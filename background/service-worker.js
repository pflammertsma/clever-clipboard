importScripts('/filestore.js');

chrome.runtime.onInstalled.addListener(async () => {
  console.log('Clever Clipboard Service Worker Activated');
  chrome.alarms.create('checkExpiry', { periodInMinutes: 1 });
  await ensureOffscreen();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'NEW_CLIP') {
    handleNewClip(message.contentType || 'text', message.content, message.hash, message.highRes);
    sendResponse({ status: 'ok' });
  } else if (message.type === 'HEARTBEAT') {
    chrome.storage.local.set({
      lastBackgroundSyncTime: Date.now(),
      lastClipboardRead: { ms: message.readMs, time: Date.now() }
    });
    sendResponse({ status: 'ok' });
  }
});

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  try {
    const mode = 'text_only'; // Options: 'all', 'text_only', 'disabled'
    chrome.storage.local.set({ offscreenMode: mode });
    
    await chrome.offscreen.createDocument({
      url: `offscreen/offscreen.html?mode=${mode}`,
      reasons: ['CLIPBOARD'],
      justification: `Monitoring clipboard transitions in ${mode} mode`
    });

    console.log(`[Service Worker] Created offscreen document in ${mode} mode`);

  } catch (err) {
    console.error('[Service Worker] Failed to create offscreen document:', err);
  }
}

// Service worker standalone data setter (avoids DOM utils.js conflicts)
function handleNewClip(contentType, content, hash, highRes) {
  chrome.storage.local.get(['history', 'deletedHashes'], (result) => {
    let history = result.history || [];
    const deletedHashes = result.deletedHashes || [];

    if (deletedHashes.includes(hash)) return;

    const exists = history.some(item => typeof item === 'object' && item.hash === hash);
    if (exists) return;

    if (contentType === 'image' && highRes) {
      chrome.storage.local.set({ [`image_${hash}`]: highRes });
    }

    const newClip = {
      type: contentType,
      content: content,
      timestamp: Date.now(),
      hash: hash
    };

    history.unshift(newClip);
    chrome.storage.local.set({ history: history.slice(0, 50) });
  });
}




chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkExpiry') {
    pruneExpired();
  }
});

// Manage offscreen lifecycles based on auto-sync toggle state
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.autoSync) {
    if (changes.autoSync.newValue === false) {
      chrome.offscreen.hasDocument().then((hasDoc) => {
        if (hasDoc) chrome.offscreen.closeDocument();
      });
    } else {
      ensureOffscreen();
    }
  }
});


function pruneExpired() {
  chrome.storage.local.get(['history', 'expirationTimeout'], (result) => {
    const history = result.history || [];
    const expirationTimeout = result.expirationTimeout || 15; // default 15 mins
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
      return true;
    });

    if (expiredItems.length > 0) {
      console.log(`[Service Worker] Pruning ${expiredItems.length} expired items from history`);

      expiredItems.forEach(item => {
        if (item.type === 'image' && item.hash) {
          chrome.storage.local.remove(`image_${item.hash}`);
        }
      });
      chrome.storage.local.set({ history: activeItems });
    }

    // Drop stored files that no longer have a history entry
    sweepFileRecords(activeItems).catch(err => console.error('[Service Worker] File sweep failed:', err));
  });
}
