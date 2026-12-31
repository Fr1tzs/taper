(() => {
  'use strict';

  const storeName = 'cycles';
  function openArchive() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) throw new Error('Archive storage is unavailable.');
      const request = indexedDB.open('taper-cycle-archive', 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Close other Taper tabs and try again.'));
      };
      request.onupgradeneeded = () => {
        if (blocked) request.transaction.abort();
        else request.result.createObjectStore(storeName);
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) return db.close();
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async function transact(keys, records) {
    if (!keys.length) return [];
    const db = await openArchive();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, records ? 'readwrite' : 'readonly');
        const store = tx.objectStore(storeName);
        const reads = [];
        tx.onabort = () => reject(tx.error || new Error('Archive transaction was interrupted.'));
        tx.oncomplete = () => {
          // A successful add request alone does not guarantee that the batch committed.
          if (records) return resolve(keys);
          const results = reads.map(request => request.result);
          if (results.includes(undefined)) reject(new Error('An archived cycle is missing on this device.'));
          else resolve(results);
        };
        try {
          // Queue the entire batch synchronously while this transaction is active.
          keys.forEach((key, i) => {
            if (records) store.add(records[i], key);
            else reads.push(store.get(key));
          });
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    } finally {
      db.close();
    }
  }

  async function putMany(records) {
    if (!Array.isArray(records)) throw new TypeError('Expected an array of cycles.');
    for (const record of records) {
      if (!Number.isSafeInteger(record?.cycle) || record.cycle < 1 ||
          !record.logs || typeof record.logs !== 'object' || Array.isArray(record.logs)) {
        throw new TypeError('Invalid archived cycle.');
      }
    }
    // Snapshot the log before awaiting IndexedDB. Random keys cannot be reused by
    // a fresh database if only the archive was cleared and old references remain.
    const snapshot = structuredClone(records);
    return transact(snapshot.map(() => crypto.randomUUID()), snapshot);
  }

  async function all(keys) {
    if (!Array.isArray(keys)) throw new TypeError('Expected an array of archive keys.');
    for (const key of keys) {
      if (typeof key !== 'string' || !key) throw new TypeError('Invalid archive key.');
    }
    return transact(keys.slice());
  }

  window.CycleArchive = {
    putMany, all,
    async put(record) { return (await putMany([record]))[0]; },
    async get(key) { return (await all([key]))[0]; }
  };
})();
