chrome.runtime.onInstalled.addListener(() => {
  console.log('Clipboard Extension Installed');
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'HELO') {
    sendResponse({ status: 'ok', msg: 'Hello from service worker' });
  }
});
