import { decryptWithPassword, encryptWithPassword, verifyPassword } from './passwordUtils';
import { secureStorage } from './secureStorage';
import * as ed25519 from '@noble/ed25519';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

const DB_NAME = 'civicverse-vault-node';
const DB_VERSION = 1;
const RECORD_STORE = 'records';
const MEDIA_STORE = 'media';
const P256_KEYS_STORAGE_KEY = 'civicverse:p256-identity:v1';

export interface ProfileRecord {
  pubKey: string;
  handle: string;
  bio: string;
  avatarConfig: Record<string, unknown>;
  featuredVaultIds: string[];
  is247Node: boolean;
  updatedAt: number;
  signature: string;
}

export interface P256IdentityKeyPairs {
  signing: CryptoKeyPair;
  encryption: CryptoKeyPair;
}

interface ExportedKeyPairs {
  signing: { publicKey: JsonWebKey; privateKey: JsonWebKey };
  encryption: { publicKey: JsonWebKey; privateKey: JsonWebKey };
}

interface StoredRecord {
  id: string;
  kind: string;
  value: unknown;
  updatedAt: number;
}

export interface StoredVaultMedia {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  lastModified: number;
  backend: 'opfs' | 'indexeddb';
}

interface StoredMediaRecord extends StoredVaultMedia {
  blob?: Blob;
}

interface CivicIdentityBackupPayload {
  identity: {
    civicId: string;
    publicKey: string;
    privateKey: string;
    did: string;
    createdAt: number;
    username?: string;
    characterConfig?: Record<string, unknown>;
    passwordHash?: string;
  };
  keyPairs: ExportedKeyPairs;
  records: StoredRecord[];
}

interface CivicIdentityBackupEnvelope {
  format: 'civicverse.identity-backup';
  version: 1;
  kdf: 'PBKDF2-SHA-256';
  iterations: 100000;
  cipher: 'AES-256-GCM';
  encryptedPayload: string;
}

let databasePromise: Promise<IDBDatabase> | null = null;
const mediaObjectUrls = new Map<string, Promise<string>>();

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(MEDIA_STORE)) {
        database.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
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
      reject(request.error || new Error('Failed to open Civicverse vault storage.'));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error('Civicverse vault storage upgrade is blocked by another tab.'));
    };
  });
  return databasePromise;
}

function transactionCompleted(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction was aborted.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = '';
  value.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function canonicalize(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function exportKeyPairs(keys: P256IdentityKeyPairs): Promise<ExportedKeyPairs> {
  const [signingPublicKey, signingPrivateKey, encryptionPublicKey, encryptionPrivateKey] = await Promise.all([
    crypto.subtle.exportKey('jwk', keys.signing.publicKey),
    crypto.subtle.exportKey('jwk', keys.signing.privateKey),
    crypto.subtle.exportKey('jwk', keys.encryption.publicKey),
    crypto.subtle.exportKey('jwk', keys.encryption.privateKey)
  ]);
  return {
    signing: { publicKey: signingPublicKey, privateKey: signingPrivateKey },
    encryption: { publicKey: encryptionPublicKey, privateKey: encryptionPrivateKey }
  };
}

async function importKeyPairs(exported: ExportedKeyPairs): Promise<P256IdentityKeyPairs> {
  const [signingPublicKey, signingPrivateKey, encryptionPublicKey, encryptionPrivateKey] = await Promise.all([
    crypto.subtle.importKey('jwk', exported.signing.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']),
    crypto.subtle.importKey('jwk', exported.signing.privateKey, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']),
    crypto.subtle.importKey('jwk', exported.encryption.publicKey, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
    crypto.subtle.importKey('jwk', exported.encryption.privateKey, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey'])
  ]);
  return {
    signing: { publicKey: signingPublicKey, privateKey: signingPrivateKey },
    encryption: { publicKey: encryptionPublicKey, privateKey: encryptionPrivateKey }
  };
}

export async function getP256IdentityKeyPairs(password: string): Promise<P256IdentityKeyPairs> {
  if (!password) throw new Error('Unlock your Civic identity before accessing P-256 keys.');
  await requestPersistentStorage();

  const stored = await secureStorage.getItem(P256_KEYS_STORAGE_KEY);
  if (stored) {
    if (!stored.startsWith('ENCRYPTED:')) {
      throw new Error('Stored P-256 identity keys are not encrypted; refusing to import them.');
    }
    const decrypted = await decryptWithPassword(stored.slice('ENCRYPTED:'.length), password);
    return importKeyPairs(JSON.parse(decrypted) as ExportedKeyPairs);
  }

  const [signing, encryption] = await Promise.all([
    crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']),
    crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey'])
  ]) as [CryptoKeyPair, CryptoKeyPair];
  const keyPairs = { signing, encryption };
  const serialized = JSON.stringify(await exportKeyPairs(keyPairs));
  const encrypted = await encryptWithPassword(serialized, password);
  await secureStorage.setItem(P256_KEYS_STORAGE_KEY, `ENCRYPTED:${encrypted}`);
  return keyPairs;
}

export async function signProfileRecord(
  profile: Omit<ProfileRecord, 'pubKey' | 'updatedAt' | 'signature'>,
  password: string
): Promise<ProfileRecord> {
  const keys = await getP256IdentityKeyPairs(password);
  const publicJwk = await crypto.subtle.exportKey('jwk', keys.signing.publicKey);
  const pubKey = encodeBase64Url(new TextEncoder().encode(canonicalize(publicJwk)));
  const unsignedProfile = { ...profile, pubKey, updatedAt: Date.now() };
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    keys.signing.privateKey,
    new TextEncoder().encode(canonicalize(unsignedProfile))
  );
  return { ...unsignedProfile, signature: encodeBase64Url(new Uint8Array(signature)) };
}

export async function verifyProfileRecord(profile: ProfileRecord): Promise<boolean> {
  try {
    const publicJwk = JSON.parse(new TextDecoder().decode(decodeBase64Url(profile.pubKey))) as JsonWebKey;
    const publicKey = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const { signature, ...unsignedProfile } = profile;
    return crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      decodeBase64Url(signature),
      new TextEncoder().encode(canonicalize(unsignedProfile))
    );
  } catch {
    return false;
  }
}

export async function saveLocalRecord<T>(kind: string, id: string, value: T): Promise<void> {
  if (!kind || !id) throw new Error('Vault record kind and id are required.');
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readwrite');
  const completed = transactionCompleted(transaction);
  transaction.objectStore(RECORD_STORE).put({ id: `${kind}:${id}`, kind, value, updatedAt: Date.now() } satisfies StoredRecord);
  await completed;
}

export async function deleteLocalRecord(kind: string, id: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readwrite');
  const completed = transactionCompleted(transaction);
  transaction.objectStore(RECORD_STORE).delete(`${kind}:${id}`);
  await completed;
}

export async function getLocalRecord<T>(kind: string, id: string): Promise<T | null> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readonly');
  const result = await requestResult(transaction.objectStore(RECORD_STORE).get(`${kind}:${id}`) as IDBRequest<StoredRecord | undefined>);
  return result ? result.value as T : null;
}

export async function listLocalRecords<T>(kind: string): Promise<Array<{ id: string; value: T; updatedAt: number }>> {
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readonly');
  const records = await requestResult(transaction.objectStore(RECORD_STORE).getAll() as IDBRequest<StoredRecord[]>);
  return records.filter(record => record.kind === kind).map(record => ({
    id: record.id.slice(kind.length + 1),
    value: record.value as T,
    updatedAt: record.updatedAt
  }));
}

export async function saveProfileRecord(profile: ProfileRecord): Promise<void> {
  if (!await verifyProfileRecord(profile)) throw new Error('Profile signature is invalid.');
  await saveLocalRecord('profile', profile.pubKey, profile);
}

async function validateIdentityBackupPayload(payload: CivicIdentityBackupPayload): Promise<void> {
  const identity = payload.identity;
  if (!identity || typeof identity.did !== 'string' || typeof identity.publicKey !== 'string' ||
      typeof identity.privateKey !== 'string' || typeof identity.createdAt !== 'number') {
    throw new Error('Identity backup is missing valid CivicID key material.');
  }
  const publicKey = await ed25519.getPublicKeyAsync(hexToBytes(identity.privateKey));
  const publicKeyHex = bytesToHex(publicKey);
  const expectedDid = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(publicKeyHex))).slice(0, 32)}`;
  if (identity.publicKey !== publicKeyHex || identity.did !== expectedDid || identity.civicId !== expectedDid) {
    throw new Error('Identity backup keys do not match its CivicID.');
  }
  if (!payload.keyPairs || !Array.isArray(payload.records)) {
    throw new Error('Identity backup is missing P-256 keys or local records.');
  }

  const keys = await importKeyPairs(payload.keyPairs);
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.signing.privateKey, challenge);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.signing.publicKey, signature, challenge)) {
    throw new Error('Identity backup P-256 signing keys do not match.');
  }

  const ephemeralKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const [sharedByEphemeral, sharedByIdentity] = await Promise.all([
    crypto.subtle.deriveBits({ name: 'ECDH', public: keys.encryption.publicKey }, ephemeralKeys.privateKey, 256),
    crypto.subtle.deriveBits({ name: 'ECDH', public: ephemeralKeys.publicKey }, keys.encryption.privateKey, 256)
  ]);
  if (bytesToHex(new Uint8Array(sharedByEphemeral)) !== bytesToHex(new Uint8Array(sharedByIdentity))) {
    throw new Error('Identity backup P-256 encryption keys do not match.');
  }

  for (const record of payload.records) {
    if (!record || typeof record.id !== 'string' || typeof record.kind !== 'string' ||
        typeof record.updatedAt !== 'number' || !record.id.startsWith(`${record.kind}:`)) {
      throw new Error('Identity backup contains an invalid local record.');
    }
    if (record.kind === 'profile' && !await verifyProfileRecord(record.value as ProfileRecord)) {
      throw new Error('Identity backup contains a profile with an invalid signature.');
    }
  }
}

async function readIdentityStorage(password: string): Promise<CivicIdentityBackupPayload['identity']> {
  const stored = await secureStorage.getItem('civicverse:identity');
  if (!stored) throw new Error('No CivicID is stored on this device.');
  const data = stored.startsWith('ENCRYPTED:')
    ? JSON.parse(await decryptWithPassword(stored.slice('ENCRYPTED:'.length), password))
    : JSON.parse(atob(stored));
  if (!data || typeof data.did !== 'string' || typeof data.passwordHash !== 'string') {
    throw new Error('Stored CivicID data is invalid.');
  }
  return data as CivicIdentityBackupPayload['identity'];
}

export async function exportIdentityBackup(password: string): Promise<Blob> {
  if (!password) throw new Error('Enter your CivicID password to export a backup.');
  const identity = await readIdentityStorage(password);
  const keyPairs = await exportKeyPairs(await getP256IdentityKeyPairs(password));
  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readonly');
  const records = await requestResult(transaction.objectStore(RECORD_STORE).getAll() as IDBRequest<StoredRecord[]>);
  const payload: CivicIdentityBackupPayload = { identity, keyPairs, records };
  const envelope: CivicIdentityBackupEnvelope = {
    format: 'civicverse.identity-backup',
    version: 1,
    kdf: 'PBKDF2-SHA-256',
    iterations: 100000,
    cipher: 'AES-256-GCM',
    encryptedPayload: await encryptWithPassword(JSON.stringify(payload), password)
  };
  return new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
}

export async function importIdentityBackup(file: File, password: string): Promise<void> {
  if (!password) throw new Error('Enter the CivicID password used to create this backup.');
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error('Identity backup must be smaller than 25 MB.');

  let envelope: CivicIdentityBackupEnvelope;
  try {
    envelope = JSON.parse(await file.text()) as CivicIdentityBackupEnvelope;
  } catch {
    throw new Error('The selected file is not a valid Civicverse identity backup.');
  }
  if (envelope.format !== 'civicverse.identity-backup' || envelope.version !== 1 ||
      envelope.kdf !== 'PBKDF2-SHA-256' || envelope.iterations !== 100000 ||
      envelope.cipher !== 'AES-256-GCM' || typeof envelope.encryptedPayload !== 'string') {
    throw new Error('The selected file uses an unsupported Civicverse backup format.');
  }

  let payload: CivicIdentityBackupPayload;
  try {
    payload = JSON.parse(await decryptWithPassword(envelope.encryptedPayload, password)) as CivicIdentityBackupPayload;
  } catch {
    throw new Error('Backup decryption failed. Check the CivicID password and backup file.');
  }
  await validateIdentityBackupPayload(payload);
  if (!payload.identity.passwordHash || !await verifyPassword(password, payload.identity.passwordHash)) {
    throw new Error('Use the CivicID password that was set when this backup was created.');
  }

  await requestPersistentStorage();
  await secureStorage.setItem('civicverse:identity', `ENCRYPTED:${await encryptWithPassword(JSON.stringify(payload.identity), password)}`);
  await secureStorage.setItem('civicverse:did', payload.identity.did);
  await secureStorage.setItem(P256_KEYS_STORAGE_KEY, `ENCRYPTED:${await encryptWithPassword(JSON.stringify(payload.keyPairs), password)}`);

  const database = await openDatabase();
  const transaction = database.transaction(RECORD_STORE, 'readwrite');
  const completed = transactionCompleted(transaction);
  const store = transaction.objectStore(RECORD_STORE);
  store.clear();
  payload.records.forEach(record => store.put(record));
  await completed;
}

async function writeToOpfs(id: string, file: File): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle('civicverse-vault', { create: true });
  const handle = await directory.getFileHandle(id, { create: true });
  const writable = await handle.createWritable();
  await writable.write(file);
  await writable.close();
}

async function removeOpfsFile(id: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle('civicverse-vault');
  try {
    await directory.removeEntry(id);
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
  }
}

export async function saveVaultMedia(file: File): Promise<StoredVaultMedia> {
  if (!file.size || !file.name) throw new Error('Choose a non-empty media file.');
  await requestPersistentStorage();

  const id = crypto.randomUUID();
  let backend: StoredVaultMedia['backend'] = 'indexeddb';
  if (typeof navigator.storage?.getDirectory === 'function') {
    try {
      await writeToOpfs(id, file);
      backend = 'opfs';
    } catch (error) {
      console.warn('[CivicVaultStore] OPFS write failed; storing media in IndexedDB instead.', error);
      try {
        await removeOpfsFile(id);
      } catch (cleanupError) {
        console.warn('[CivicVaultStore] Failed to remove partial OPFS media file.', cleanupError);
      }
    }
  }

  const record: StoredMediaRecord = {
    id,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    lastModified: file.lastModified,
    backend,
    ...(backend === 'indexeddb' ? { blob: file } : {})
  };
  try {
    const database = await openDatabase();
    const transaction = database.transaction(MEDIA_STORE, 'readwrite');
    const completed = transactionCompleted(transaction);
    transaction.objectStore(MEDIA_STORE).put(record);
    await completed;
  } catch (error) {
    if (backend === 'opfs') {
      try {
        await removeOpfsFile(id);
      } catch (cleanupError) {
        console.warn('[CivicVaultStore] Failed to remove unindexed OPFS media file.', cleanupError);
      }
    }
    throw error;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('civicverse:vault-media-changed'));
  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    size: record.size,
    lastModified: record.lastModified,
    backend: record.backend
  };
}

export async function listVaultMedia(): Promise<StoredVaultMedia[]> {
  const database = await openDatabase();
  const transaction = database.transaction(MEDIA_STORE, 'readonly');
  const records = await requestResult(transaction.objectStore(MEDIA_STORE).getAll() as IDBRequest<StoredMediaRecord[]>);
  return records.map(({ id, name, mimeType, size, lastModified, backend }) => ({
    id, name, mimeType, size, lastModified, backend
  }));
}

export async function getVaultMediaFile(id: string): Promise<File> {
  const database = await openDatabase();
  const transaction = database.transaction(MEDIA_STORE, 'readonly');
  const record = await requestResult(transaction.objectStore(MEDIA_STORE).get(id) as IDBRequest<StoredMediaRecord | undefined>);
  if (!record) throw new Error(`Vault media ${id} was not found.`);

  let blob: Blob;
  if (record.backend === 'opfs') {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('civicverse-vault');
    const handle = await directory.getFileHandle(id);
    blob = await handle.getFile();
  } else if (record.blob) {
    blob = record.blob;
  } else {
    throw new Error(`Vault media ${id} has no stored file data.`);
  }
  return new File([blob], record.name, { type: record.mimeType, lastModified: record.lastModified });
}

export function getVaultMediaObjectUrl(id: string): Promise<string> {
  const cached = mediaObjectUrls.get(id);
  if (cached) return cached;

  const url = getVaultMediaFile(id).then(file => URL.createObjectURL(file));
  mediaObjectUrls.set(id, url);
  void url.catch(() => {
    if (mediaObjectUrls.get(id) === url) mediaObjectUrls.delete(id);
  });
  return url;
}

async function revokeVaultMediaObjectUrl(id: string): Promise<void> {
  const cached = mediaObjectUrls.get(id);
  if (!cached) return;
  mediaObjectUrls.delete(id);
  try {
    URL.revokeObjectURL(await cached);
  } catch (error) {
    console.warn(`[CivicVaultStore] Could not release media URL for ${id}.`, error);
  }
}

export async function deleteVaultMedia(id: string): Promise<void> {
  const database = await openDatabase();
  const readTransaction = database.transaction(MEDIA_STORE, 'readonly');
  const record = await requestResult(readTransaction.objectStore(MEDIA_STORE).get(id) as IDBRequest<StoredMediaRecord | undefined>);
  if (!record) {
    await revokeVaultMediaObjectUrl(id);
    return;
  }
  await revokeVaultMediaObjectUrl(id);
  if (record.backend === 'opfs' && typeof navigator.storage?.getDirectory === 'function') {
    await removeOpfsFile(id);
  }
  const transaction = database.transaction(MEDIA_STORE, 'readwrite');
  const completed = transactionCompleted(transaction);
  transaction.objectStore(MEDIA_STORE).delete(id);
  await completed;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('civicverse:vault-media-changed'));
}

export async function closeCivicVaultStore(): Promise<void> {
  await Promise.all([...mediaObjectUrls.keys()].map(revokeVaultMediaObjectUrl));
  if (!databasePromise) return;
  const database = await databasePromise;
  database.close();
  databasePromise = null;
}
