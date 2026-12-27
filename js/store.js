// The optional copy kept on this device. Nothing is stored unless the visitor ticks the box.

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('community-archive', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('files', mode);
      const req = action(tx.objectStore('files'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const key = (fileId) => fileId || 'local';
export const loadSaved = (fileId) => run('readonly', (s) => s.get(key(fileId))).catch(() => null);
export const save = (fileId, blob) => run('readwrite', (s) => s.put(blob, key(fileId)));
export const forget = (fileId) => run('readwrite', (s) => s.delete(key(fileId)));
