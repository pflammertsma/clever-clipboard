// Helper to compute are simple hash for de-duplicating deleted items
const getHash = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash.toString(16);
};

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
        <p style="margin-bottom: 8px;">No items in history.</p>
        <span style="font-size: 12px;">Copied text or images will appear here. They are only stored locally and expire based on your settings.</span>
      </div>`;
    return;
  }

  historyList.innerHTML = ''; // Clear
  history.forEach((item, index) => {
    const isImage = typeof item === 'object' && item.type === 'image';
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
    } else {
      displayContent = `<p class="snippet">${escapeHtml(content)}</p>`;
    }

    const itemDiv = document.createElement('div');
    itemDiv.className = 'history-item glass';
    itemDiv.setAttribute('data-id', index);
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

    historyList.appendChild(itemDiv);
  });
};

// Process read clipboard text and save to storage
const processClipboardText = (content, type = 'text', passedHash = null, bypassDeletions = false) => {
  const statusBadge = document.getElementById('statusBadge');

  if (!content || content.trim() === '') {
    if (statusBadge && type === 'text') {
      statusBadge.textContent = 'Empty Clip';
      statusBadge.className = 'status-badge';
    }
    return;
  }

  const contentHash = passedHash || getHash(content);

  chrome.storage.local.get(['history', 'deletedHashes'], (result) => {
    const history = result.history || [];
    const deletedHashes = result.deletedHashes || [];

    if (!bypassDeletions && deletedHashes.includes(contentHash)) {
      console.log('Skipping item because it was previously deleted. Cannot let it reappear.');
      return;
    }

    if (statusBadge) {
      statusBadge.textContent = type === 'image' ? 'Image Synced' : 'Clip Sync';
      statusBadge.className = 'status-badge success';
    }

    if (history.length > 0 && typeof history[0] === 'object' && history[0].content === content) {
      return;
    }

    history.unshift({ type, content, hash: contentHash, timestamp: new Date().toISOString() });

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
const checkClipboardAndSync = (bypassDeletions = false) => {
  const statusBadge = document.getElementById('statusBadge');

  if (!navigator.clipboard || !navigator.clipboard.read) {
    console.log('Clipboard reading not supported');
    return;
  }

  navigator.clipboard.read().then((items) => {
    let found = false;

    for (const item of items) {
      const imageType = item.types.find(t => t.startsWith('image/'));
      const textType = item.types.find(t => t === 'text/plain');

      if (imageType) {
        item.getType(imageType).then((blob) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            const highResBase64 = e.target.result;
            const contentHash = getHash(highResBase64);

            const img = new Image();
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const maxSize = 200; // Thumbnail max bound
              let width = img.width;
              let height = img.height;

              if (width > height) {
                if (width > maxSize) {
                  height *= maxSize / width;
                  width = maxSize;
                }
              } else {
                if (height > maxSize) {
                  width *= maxSize / height;
                  height = maxSize;
                }
              }

              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(img, 0, 0, width, height);

              // Use JPEG for significantly smaller Base64 size
              const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8); 
              
              // Save high-resolution separately, and thumbnail in history list
              chrome.storage.local.set({ [`image_${contentHash}`]: highResBase64 }, () => {
                processClipboardText(compressedBase64, 'image', contentHash, bypassDeletions);
              });
            };
            img.src = highResBase64;
          };
          reader.readAsDataURL(blob);
        });
        found = true;
        break;
      }
 else if (textType) {
        item.getType(textType).then((blob) => {
          blob.text().then((text) => {
            processClipboardText(text, 'text', null, bypassDeletions);
          });
        });
        found = true;
        break;
      }
    }

    if (!found && statusBadge) {
      statusBadge.textContent = 'Empty Clip';
      statusBadge.className = 'status-badge';
    }
  }).catch((err) => {
    console.log('Advanced read() failed, falling back to readText() or textarea fallback...', err);

    navigator.clipboard.readText().then((text) => {
      processClipboardText(text, 'text', null, bypassDeletions);
    }).catch((txtErr) => {
      console.log('Modern readText failed, trying textarea fallback:', txtErr);
      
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
          processClipboardText(text, 'text', null, bypassDeletions);
        } else {
          if (statusBadge) {
            statusBadge.textContent = 'Click to Sync';
            statusBadge.className = 'status-badge error';
          }
        }
      } catch (fallbackErr) {
        console.error('All clipboard reads and fallbacks failed:', fallbackErr);
        if (statusBadge) {
          statusBadge.textContent = 'Click to Sync';
          statusBadge.className = 'status-badge error';
        }
      }
    });
  });
};

// Load history from storage
const loadHistory = () => {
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

    renderHistory(activeItems);
  });
};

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
      checkClipboardAndSync();
    });
    statusBadge.style.cursor = 'pointer';
  }

  // Init UI from cache first
  loadHistory();

  chrome.storage.local.get(['autoSync', 'expirationTimeout'], (result) => {
    let autoSync = result.autoSync !== false;
    let expirationTimeout = result.expirationTimeout || 15;

    if (autoSyncToggle) {
      autoSyncToggle.checked = autoSync;
      autoSyncToggle.addEventListener('change', (e) => {
        chrome.storage.local.set({ autoSync: e.target.checked }, () => {
          if (statusBadge) {
            statusBadge.textContent = e.target.checked ? 'Clip Sync' : 'Manual';
            statusBadge.className = e.target.checked ? 'status-badge success' : 'status-badge';
          }
        });
      });
    }

    if (expirationTimeoutSelect) {
      expirationTimeoutSelect.value = expirationTimeout;
      expirationTimeoutSelect.addEventListener('change', (e) => {
        chrome.storage.local.set({ expirationTimeout: parseInt(e.target.value) });
      });
    }

    if (statusBadge) {
      statusBadge.textContent = autoSync ? 'Clip Sync' : 'Manual';
      statusBadge.className = autoSync ? 'status-badge success' : 'status-badge';
    }

    if (autoSync) {
      setTimeout(() => {
        checkClipboardAndSync();
      }, 150);
    }
  });

  if (manualSyncBtn) {
    manualSyncBtn.addEventListener('click', () => {
      checkClipboardAndSync(true); // Bypass deleted hashes!
    });
  }
  
  const clearSearchBtn = document.getElementById('clearSearchBtn');

  const updateClearButton = () => {
    if (clearSearchBtn) {
      clearSearchBtn.style.display = searchInput.value.length > 0 ? 'flex' : 'none';
    }
  };

  // Search Filter Simulation
  searchInput.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const items = historyList.querySelectorAll('.history-item');

    items.forEach(item => {
      const snippetEl = item.querySelector('.snippet');
      const isImage = !!item.querySelector('.thumbnail-img');
      let text = '';

      if (snippetEl) {
        text = snippetEl.textContent.toLowerCase();
      } else if (isImage) {
        text = 'image screenshot png jpg'; // Let users search for images by typing 'image'
      }

      if (text.includes(term)) {
        item.style.display = 'flex';
      } else {
        item.style.display = 'none';
      }
    });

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
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.blur();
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
          const hash = getHash(content);
          if (!deletedHashes.includes(hash)) {
            deletedHashes.push(hash);
          }
        }

        history.splice(index, 1);
        chrome.storage.local.set({ history, deletedHashes }, () => {
          renderHistory(history);
        });
      });
      return; // Stop any further actions
    }

    const snippetEl = item.querySelector('.snippet');
    const imgEl = item.querySelector('.thumbnail-img');

    if (!snippetEl && !imgEl) return;

    const isImage = !!imgEl;
    const content = isImage ? imgEl.src : (snippetEl ? snippetEl.textContent : '');

    if (copyBtn) {
      if (isImage) {
        alert('Copying images back to the clipboard is not yet supported in this UI. Only text is supported.');
        return;
      }

      console.log('Copying to clipboard:', content);

      const originalSvg = copyBtn.innerHTML;
      copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-green-500"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      copyBtn.style.color = '#10b981';

      setTimeout(() => {
        copyBtn.innerHTML = originalSvg;
        copyBtn.style.color = '';
      }, 1500);

      navigator.clipboard.writeText(content).then(() => {
        console.log('Success');
      }).catch(err => {
        console.error('Failed to copy', err);
      });
    } else {
      // Whole item clicked: Insert into active tab!
      console.log('Inserting into active tab:', isImage ? 'Image' : content);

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

        const itemHash = item.getAttribute('data-hash');
        let contentToInject = content;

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

  clearBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all history?')) {
      chrome.storage.local.set({ history: [] }, () => {
        renderHistory([]);
        console.log('History cleared');
      });
    }
  });

});
