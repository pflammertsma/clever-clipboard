// Shared Hashing utility
const getHash = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return hash.toString(16);
};

// Shared Thumbnail creation utility for base64 images
const createThumbnail = (fullResBase64, callback) => {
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
    callback(compressedBase64);
  };
  img.src = fullResBase64;
};

// Shared Storage Setter for Clipping history
const addClipToStorage = (type, content, hash, highRes, options = {}, callback) => {
  const bypassDeletions = options.bypassDeletions || false;
  
  chrome.storage.local.get(['history', 'deletedHashes'], (result) => {
    let history = result.history || [];
    const deletedHashes = result.deletedHashes || [];

    if (!bypassDeletions && deletedHashes.includes(hash)) {
      if (callback) callback(false); // Ignored because user deleted it
      return;
    }


    const exists = history.some(item => typeof item === 'object' && item.hash === hash);
    if (exists) {
      if (callback) callback(false); // Ignored because duplicate
      return;
    }

    if (type === 'image' && highRes) {
      chrome.storage.local.set({ [`image_${hash}`]: highRes });
    }

    const newClip = {
      type: type,
      content: content, // Thumbnail for image, textual payload for strings
      timestamp: Date.now(),
      hash: hash
    };

    history.unshift(newClip);
    
    // Cap history limit to standard 50 items
    chrome.storage.local.set({ history: history.slice(0, 50) }, () => {
      if (callback) callback(true);
    });
  });
};
