// Helper to escape HTML to prevent injection
const escapeHtml = (text) => {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
};

// Render history list from array
const renderHistory = (history) => {
  const historyList = document.getElementById('historyList');
  if (!historyList) return;

  if (history.length === 0) {
    historyList.innerHTML = `
      <div class="empty-state glass" style="padding: 20px; text-align: center; color: #94a3b8; border-radius: 12px;">
        <p>No items in history</p>
        <span style="font-size: 12px;">Copy text in your browser to see it appear here</span>
      </div>`;
    return;
  }

  historyList.innerHTML = ''; // Clear
  history.forEach((text, index) => {
    const item = document.createElement('div');
    item.className = 'history-item glass';
    item.dataset.id = index;
    item.innerHTML = `
      <div class="item-content">
          <p class="snippet">${escapeHtml(text)}</p>
          <span class="time">Saved Item</span>
      </div>
      <button class="action-btn copy" title="Copy">
           <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
      </button>
    `;
    historyList.appendChild(item);
  });
};

// Process read clipboard text and save to storage
const processClipboardText = (text) => {
  const statusBadge = document.getElementById('statusBadge');

  if (!text || text.trim() === '') {
    if (statusBadge) {
      statusBadge.textContent = 'Empty Clip';
      statusBadge.className = 'status-badge';
    }
    return;
  }

  if (statusBadge) {
    statusBadge.textContent = 'Clip Sync';
    statusBadge.className = 'status-badge success';
  }

  chrome.storage.local.get(['history'], (result) => {
    const history = result.history || [];
    
    if (history.length > 0 && history[0] === text) {
      return;
    }

    history.unshift(text);

    if (history.length > 50) {
      history.pop();
    }

    chrome.storage.local.set({ history }, () => {
      console.log('Clipboard auto-saved to extension storage');
      renderHistory(history);
    });
  });
};

// Check clipboard and sync with storage
const checkClipboardAndSync = () => {
  const statusBadge = document.getElementById('statusBadge');

  navigator.clipboard.readText().then((text) => {
    processClipboardText(text);
  }).catch((err) => {
    console.log('Modern read failed, trying textarea fallback:', err);
    
    try {
      const pasteArea = document.createElement('textarea');
      pasteArea.style.position = 'absolute';
      pasteArea.style.left = '-9999px';
      document.body.appendChild(pasteArea);
      pasteArea.focus();
      document.execCommand('paste');
      const text = pasteArea.value;
      document.body.removeChild(pasteArea);

      if (text) {
        processClipboardText(text);
      } else {
        if (statusBadge) {
          statusBadge.textContent = 'Click to Sync';
          statusBadge.className = 'status-badge error';
        }
      }
    } catch (fallbackErr) {
      console.error('Both modern read and fallback failed:', fallbackErr);
      if (statusBadge) {
        statusBadge.textContent = 'Click to Sync';
        statusBadge.className = 'status-badge error';
      }
    }
  });
};

// Load history from storage
const loadHistory = () => {
  chrome.storage.local.get(['history'], (result) => {
    renderHistory(result.history || []);
  });
};

document.addEventListener('DOMContentLoaded', () => {
  console.log('Clever Clipboard Extension Popup Loaded');

  const searchInput = document.getElementById('searchInput');
  const historyList = document.getElementById('historyList');
  const clearBtn = document.getElementById('clearBtn');
  const statusBadge = document.getElementById('statusBadge');

  if (statusBadge) {
    statusBadge.addEventListener('click', () => {
      checkClipboardAndSync();
    });
    statusBadge.style.cursor = 'pointer';
  }

  // Init UI
  loadHistory();
  
  // Attempt to read clipboard on open
  checkClipboardAndSync();

  // Search Filter Simulation
  searchInput.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const items = historyList.querySelectorAll('.history-item');

    items.forEach(item => {
      const text = item.querySelector('.snippet').textContent.toLowerCase();
      if (text.includes(term)) {
        item.style.display = 'flex';
      } else {
        item.style.display = 'none';
      }
    });
  });

  // Handle item click (Insert or Copy)
  historyList.addEventListener('click', (e) => {
    const item = e.target.closest('.history-item');
    const copyBtn = e.target.closest('.copy');

    if (!item) return;

    const snippetEl = item.querySelector('.snippet');
    if (!snippetEl) return;
    
    // Always use snippetText context, default to empty
    const text = snippetEl.textContent || ''; 

    if (copyBtn) {
      // Action button "Copy" clicked
      console.log('Copying to clipboard:', text);

      const originalSvg = copyBtn.innerHTML;
      copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-green-500"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      copyBtn.style.color = '#10b981';

      setTimeout(() => {
        copyBtn.innerHTML = originalSvg;
        copyBtn.style.color = '';
      }, 1500);

      navigator.clipboard.writeText(text).then(() => {
        console.log('Success');
      }).catch(err => {
        console.error('Failed to copy', err);
      });
    } else {
      // Whole item clicked: Insert into active tab!
      console.log('Inserting into active tab:', text);

      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab || !activeTab.id) return;

        // Gracefully ignore system pages (chrome://, about:, etc.) to avoid throwing console errors
        if (activeTab.url && (activeTab.url.startsWith('chrome://') || activeTab.url.startsWith('about:') || activeTab.url.startsWith('edge://') || activeTab.url.startsWith('chrome-extension://'))) {
          const statusBadge = document.getElementById('statusBadge');
          if (statusBadge) {
            statusBadge.textContent = 'System Page Unsupported';
            statusBadge.className = 'status-badge error';
          }
          console.log('Skipping injection on system page');
          return; // Early return to avoid throwing an unhandled error
        }

        chrome.scripting.executeScript({
          target: { tabId: activeTab.id, allFrames: true },
          func: (textToInsert) => {
            let activeEl = document.activeElement;

            if (!activeEl || activeEl === document.body) {
              activeEl = document.querySelector('div[contenteditable="true"]') || 
                         document.querySelector('textarea:not([style*="display: none"])') || 
                         document.querySelector('input[type="text"]');
            }

            if (!activeEl) return false;

            if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable) {
              activeEl.focus(); // Ensure it takes focus
              
              if (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') {
                const start = activeEl.selectionStart;
                const end = activeEl.selectionEnd;
                const val = activeEl.value;

                if (start !== undefined && end !== undefined) {
                  activeEl.value = val.substring(0, start) + textToInsert + val.substring(end);
                  activeEl.selectionStart = activeEl.selectionEnd = start + textToInsert.length;
                } else {
                  activeEl.value += textToInsert;
                }
              } else if (activeEl.isContentEditable) {
                const dataTransfer = new DataTransfer();
                dataTransfer.setData('text/plain', textToInsert);

                const event = new InputEvent('input', {
                  inputType: 'insertText',
                  data: textToInsert,
                  dataTransfer: dataTransfer,
                  bubbles: true,
                  cancelable: true,
                });

                activeEl.dispatchEvent(event);
                
                if (!activeEl.textContent.includes(textToInsert)) {
                   document.execCommand('insertText', false, textToInsert);
                }
              }

              activeEl.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            } else {
              return document.execCommand('insertText', false, textToInsert);
            }
          },
          args: [text]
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
            }
          }
        }).catch((err) => {
          console.error('Failed to inject script:', err);
          const statusBadge = document.getElementById('statusBadge');
          if (statusBadge) {
            if (err && err.message && err.message.includes('policy')) {
              statusBadge.textContent = 'Blocked by Site Policy';
            } else {
              statusBadge.textContent = 'Unsupported Page';
            }
            statusBadge.className = 'status-badge error';
          }
        });
      });
    }
  });

  clearBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all history?')) {
      chrome.storage.local.set({ history: [] }, () => {
        renderHistory([]);
        console.log('History cleared');
      });
    }
  });

});
