// Audio never leaves the device: each phone keeps its own copy per song.
const DB = "visor-audio";
const STORE = "audio";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
export const saveAudio = (songId: string, file: Blob) =>
  run("readwrite", (s) => s.put(file, songId)).then(() => undefined);
export const loadAudio = (songId: string) =>
  run<Blob | undefined>("readonly", (s) => s.get(songId));
export const removeAudio = (songId: string) =>
  run("readwrite", (s) => s.delete(songId)).then(() => undefined);
