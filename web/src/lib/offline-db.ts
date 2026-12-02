const DB_NAME = 'pvz-hub-offline-v1';
const DB_VERSION = 1;
const STORE_NAME = 'pendingSaves';

export interface PendingSaveEntry {
  userId: string;
  saveId: string;
  originType?: 'from_zero' | 'full_unlock';
  expectedRevision: number;
  lastActiveMode?: string | null;
  files: Record<string, string>; // filename -> base64
  contentSha256: string;
  updatedAt: string;
}

function promisifyReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ['userId', 'saveId'] });
        store.createIndex('byUser', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline DB'));
  });
}

export async function putPendingSave(entry: PendingSaveEntry): Promise<void> {
  if (!entry.userId || !entry.saveId) {
    throw new Error('userId and saveId are required for offline pending saves');
  }
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    await waitTx(tx);
  } finally {
    db.close();
  }
}

export async function getPendingSave(
  userId: string,
  saveId: string
): Promise<PendingSaveEntry | undefined> {
  if (!userId || !saveId) return undefined;
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const result = await promisifyReq(tx.objectStore(STORE_NAME).get([userId, saveId]));
    await waitTx(tx);
    return result as PendingSaveEntry | undefined;
  } finally {
    db.close();
  }
}

export async function acknowledgePendingSave(
  uploaded: PendingSaveEntry,
  revision: number,
  cloudHash?: string
): Promise<PendingSaveEntry | undefined> {
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const done = waitTx(tx);
    const store = tx.objectStore(STORE_NAME);
    const key = [uploaded.userId, uploaded.saveId];
    let remaining: PendingSaveEntry | undefined;
    // Keep the read and conditional write in the same live transaction, including on WebKit.
    const req = store.get(key);
    req.onsuccess = () => {
      remaining = req.result as PendingSaveEntry | undefined;
      if (!remaining || remaining.expectedRevision !== uploaded.expectedRevision) return;
      if (remaining.contentSha256 === uploaded.contentSha256 || remaining.contentSha256 === cloudHash) {
        store.delete(key);
        remaining = undefined;
      } else {
        remaining.expectedRevision = revision;
        store.put(remaining);
      }
    };
    await done;
    return remaining;
  } finally {
    db.close();
  }
}

export async function listPendingSavesForUser(userId: string): Promise<PendingSaveEntry[]> {
  if (!userId) return [];
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('byUser');
    const entries = await promisifyReq(index.getAll(IDBKeyRange.only(userId)));
    await waitTx(tx);
    return (entries as PendingSaveEntry[]).filter((e) => e.userId === userId);
  } finally {
    db.close();
  }
}

export async function deletePendingSave(userId: string, saveId: string): Promise<void> {
  if (!userId || !saveId) return;
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete([userId, saveId]);
    await waitTx(tx);
  } finally {
    db.close();
  }
}

export async function clearAllPendingForUser(userId: string): Promise<void> {
  if (!userId) return;
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('byUser');
    const keys = await promisifyReq(index.getAllKeys(IDBKeyRange.only(userId)));
    for (const key of keys) {
      store.delete(key);
    }
    await waitTx(tx);
  } finally {
    db.close();
  }
}
