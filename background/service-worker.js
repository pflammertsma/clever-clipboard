chrome.runtime.onInstalled.addListener(() => {
  console.log('Clever Clipboard Service Worker Activated');
  // Set up 1-minute recurring alarm to prune expired clipboard items
  chrome.alarms.create('checkExpiry', { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkExpiry') {
    pruneExpired();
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
  });
}
