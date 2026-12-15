// IndexedDB-backed storage for copied files.
// Shared by the popup and the service worker, so it must not touch the DOM.

const FILE_DB_NAME = 'clever-clipboard-files';
const FILE_STORE_NAME = 'files';
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
const FILE_SWEEP_GRACE_MS = 60 * 1000;   // Never sweep records younger than this

const openFileDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(FILE_DB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(FILE_STORE_NAME, { keyPath: 'hash' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Runs a single request against the file store and resolves with its result.
const withFileStore = async (mode, operation) => {
  const db = await openFileDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(FILE_STORE_NAME, mode);
      const request = operation(tx.objectStore(FILE_STORE_NAME));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

// record: { hash, name, mime, size, buffer (ArrayBuffer) }
const putFileRecord = (record) =>
  withFileStore('readwrite', (store) => store.put({ ...record, addedAt: Date.now() }));

const getFileRecord = (hash) =>
  withFileStore('readonly', (store) => store.get(hash));

const deleteFileRecord = (hash) =>
  withFileStore('readwrite', (store) => store.delete(hash));

const clearFileRecords = () =>
  withFileStore('readwrite', (store) => store.clear());

// Deletes stored files that are no longer referenced by the clip history
// (expired, pushed past the history limit, or deleted).
const sweepFileRecords = async (history) => {
  const liveHashes = new Set(
    (history || [])
      .filter(item => typeof item === 'object' && item.type === 'file' && item.hash)
      .map(item => item.hash)
  );
  const now = Date.now();
  const db = await openFileDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(FILE_STORE_NAME, 'readwrite');
      const cursorRequest = tx.objectStore(FILE_STORE_NAME).openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        const record = cursor.value;
        // The grace period protects a file that was stored moments before its
        // history entry is written.
        const isSettled = (now - (record.addedAt || 0)) > FILE_SWEEP_GRACE_MS;
        if (isSettled && !liveHashes.has(record.hash)) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

// Content hash for a file, so the same file copied twice is de-duplicated.
const getFileHash = async (buffer) => {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const hex = Array.from(new Uint8Array(digest).slice(0, 8))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
  return `f${hex}`;
};

const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
