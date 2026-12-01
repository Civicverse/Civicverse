const DB_NAME = 'civicverse-avatar-backdrop';
const DB_VERSION = 1;
const STORE_NAME = 'backdrops';
const BACKDROP_KEY = 'avatar-room';
export const AVATAR_BACKDROP_CHANGE_EVENT = 'civicverse:avatar-backdrop-change';

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Local browser storage is not available.'));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error || new Error('Could not open local avatar background storage.'));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error('Local avatar background storage is blocked by another tab.'));
    };
  });
  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not read the local avatar background.'));
  });
}

function transactionCompleted(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Local avatar background storage failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('Local avatar background storage was cancelled.'));
  });
}

function notifyBackdropChange(): void {
  window.dispatchEvent(new Event(AVATAR_BACKDROP_CHANGE_EVENT));
}

export async function getLocalAvatarBackdrop(): Promise<Blob | undefined> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const result = await requestResult(transaction.objectStore(STORE_NAME).get(BACKDROP_KEY));
  return result instanceof Blob ? result : undefined;
}

export async function saveLocalAvatarBackdrop(file: File): Promise<void> {
  if (!file.type.startsWith('video/')) {
    throw new Error('Choose a video file, such as MP4 or WebM.');
  }

  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).put(file, BACKDROP_KEY);
  await transactionCompleted(transaction);
  notifyBackdropChange();
}

export async function removeLocalAvatarBackdrop(): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).delete(BACKDROP_KEY);
  await transactionCompleted(transaction);
  notifyBackdropChange();
}
