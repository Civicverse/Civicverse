const DB_NAME = 'civicverse-avatar-backdrop';
const DB_VERSION = 1;
const STORE_NAME = 'backdrops';
const BACKDROP_KEY = 'avatar-room';
export const AVATAR_BACKDROP_CHANGE_EVENT = 'civicverse:avatar-backdrop-change';

export function getAvatarBackdropStorageKey(civicId: string): string {
  return `${BACKDROP_KEY}:${encodeURIComponent(civicId.trim() || 'guest')}`;
}

export function getAvatarBackdropMimeType(file: Pick<File, 'name' | 'type'>): string | null {
  const declaredType = file.type.split(';', 1)[0].trim().toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase();
  const extensionType = extension === 'gif'
    ? 'image/gif'
    : extension === 'mp4'
      ? 'video/mp4'
      : extension === 'webm'
        ? 'video/webm'
        : null;
  const supportedTypes = new Set(['image/gif', 'video/mp4', 'video/webm']);

  if (supportedTypes.has(declaredType)) return declaredType;
  if (!declaredType) return extensionType;
  return null;
}

interface CivicverseBrowserBridge {
  gatewayApiBaseUrl: (callback: (baseUrl: string) => void) => void;
}

function getGatewayApiBaseUrl(): Promise<string> {
  const bridge = (window as Window & {
    lifeLabCivicverseBrowserBridge?: CivicverseBrowserBridge;
  }).lifeLabCivicverseBrowserBridge;
  if (!bridge) {
    return Promise.reject(new Error('Video conversion is only available in the LIFE LAB Civicverse browser.'));
  }

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error('LIFE LAB did not respond to the video conversion request.'));
    }, 5000);
    bridge.gatewayApiBaseUrl(baseUrl => {
      window.clearTimeout(timeout);
      if (!baseUrl) {
        reject(new Error('LIFE LAB did not provide its local video converter address.'));
        return;
      }
      resolve(baseUrl.replace(/\/+$/, ''));
    });
  });
}

async function verifyBackdropCanPlay(file: File): Promise<void> {
  const objectUrl = URL.createObjectURL(file);
  try {
    if (file.type === 'image/gif') {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const video = document.createElement('video');
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('The converted video did not start decoding.'));
      }, 15000);
      const cleanup = () => {
        window.clearTimeout(timeout);
        video.removeAttribute('src');
        video.load();
      };
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadeddata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          cleanup();
          resolve();
        }
      };
      video.onerror = () => {
        cleanup();
        reject(new Error('The converted video could not be decoded by this browser.'));
      };
      video.src = objectUrl;
      video.load();
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareLocalAvatarBackdrop(file: File): Promise<File> {
  const mimeType = getAvatarBackdropMimeType(file);
  if (!mimeType) throw new Error('Choose an animated GIF, MP4, or WebM background.');
  if (mimeType === 'image/gif') {
    await verifyBackdropCanPlay(file);
    return file;
  }

  const baseUrl = await getGatewayApiBaseUrl();
  const formData = new FormData();
  formData.append('file', file);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/civicverse/avatar-background/transcode`, {
      method: 'POST',
      body: formData
    });
  } catch (error) {
    console.error('[AvatarBackdrop] Could not reach the LIFE LAB video converter.', error);
    throw new Error('LIFE LAB could not reach its local video converter.');
  }

  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error || 'LIFE LAB could not convert this video for playback.');
  }

  const converted = await response.blob();
  if (converted.type !== 'video/webm' || converted.size === 0) {
    throw new Error('LIFE LAB returned an invalid converted video.');
  }
  const filename = file.name.replace(/\.[^.]+$/, '') || 'avatar-background';
  const playableFile = new File([converted], `${filename}.webm`, { type: 'video/webm' });
  await verifyBackdropCanPlay(playableFile);
  return playableFile;
}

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

export async function getLocalAvatarBackdrop(storageKey = BACKDROP_KEY): Promise<Blob | undefined> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readonly');
  const result = await requestResult(transaction.objectStore(STORE_NAME).get(storageKey));
  return result instanceof Blob ? result : undefined;
}

export async function saveLocalAvatarBackdrop(file: File, storageKey = BACKDROP_KEY): Promise<void> {
  const mimeType = getAvatarBackdropMimeType(file);
  if (!mimeType) throw new Error('Choose an animated GIF, MP4, or WebM background.');

  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const storedFile = file.type === mimeType
    ? file
    : new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
  transaction.objectStore(STORE_NAME).put(storedFile, storageKey);
  await transactionCompleted(transaction);
  notifyBackdropChange();
}

export async function removeLocalAvatarBackdrop(storageKey = BACKDROP_KEY): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  transaction.objectStore(STORE_NAME).delete(storageKey);
  await transactionCompleted(transaction);
  notifyBackdropChange();
}
