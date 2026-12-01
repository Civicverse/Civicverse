import CivicIdentity from '../lib/civicIdentity';
import { decryptWithPassword, encryptWithPassword } from '../lib/passwordUtils';
import { deleteLocalRecord, getLocalRecord, getP256IdentityKeyPairs, listLocalRecords, saveLocalRecord } from '../lib/civicVaultStore';
import * as ed25519 from '@noble/ed25519';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { CharacterConfig, CivicUser } from '../store/gameStore';
import {
  getCivicSocialPeer,
  registerCivicDirectMessageHandler,
  sendCivicDirectMessage,
  verifyCivicPresenceIdentity,
  type CivicPresenceRecord
} from './socialMesh';
import { getLocalSocialEvents, publishSocialEvent, subscribeLocalSocialChanges, syncLocalSocialEvents } from './socialRecords';

export type SocialTheme = 'nebula' | 'aurora' | 'sunset' | 'ocean' | 'synthwave' | 'forest';
export type SocialCursor = 'sparkle' | 'comet' | 'crosshair' | 'none';
export type SocialEffect = 'none' | 'stars' | 'aurora' | 'glow';

export interface SocialProfile {
  civicId: string;
  username: string;
  about: string;
  status: string;
  theme: SocialTheme;
  cursor: SocialCursor;
  effect: SocialEffect;
  backgroundColor: string;
  character: CharacterConfig | null;
  updatedAt: number;
}

export type StorefrontSignStyle = 'neon' | 'marquee' | 'scanline' | 'rainbow' | 'glitch';
export interface StorefrontSign {
  civicId: string;
  banner: string;
  style: StorefrontSignStyle;
  updatedAt: number;
}

export interface SocialPost {
  id: string;
  kind?: 'post' | 'status';
  authorId: string;
  authorName?: string;
  content: string;
  media: { name: string; mimeType: string; dataUrl?: string; url?: string } | null;
  createdAt: number;
  reactions: Record<string, 'like' | 'dislike'>;
}

export interface SocialGroup {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  memberIds: string[];
  createdAt: number;
}

export interface SocialFeed {
  posts: SocialPost[];
  groups: SocialGroup[];
}

export interface DirectMessage {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: number;
  expiresAt: number;
  deliveryStatus?: 'sent' | 'queued' | 'expired';
}

interface EncryptedDirectMessage extends Omit<DirectMessage, 'content'> {
  envelope: { ciphertext: string; iv: string; senderPublicKey: JsonWebKey };
}

interface StoredDirectMessage extends Omit<DirectMessage, 'content'> {
  peerId: string;
  encryptedContent: string;
}

interface CivicP2PDirectMessage {
  type: 'civic_direct_message_v1';
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  createdAt: number;
  expiresAt: number;
  envelope: { ciphertext: string; iv: string; senderPublicKey: JsonWebKey };
  identityPublicKey: string;
  signature: string;
}

interface StoredPeerEncryptionKey {
  presence: CivicPresenceRecord;
}

const directMessageSubscribers = new Map<string, Set<(message: DirectMessage) => void>>();
const flushingDirectMessageIds = new Set<string>();
const encodeBase64Url = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const decodeBase64Url = (value: string) => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
};

function isBase64Url(value: unknown, minLength: number, maxLength: number): value is string {
  return typeof value === 'string' && value.length >= minLength && value.length <= maxLength &&
    value.length % 4 !== 1 && /^[A-Za-z0-9_-]+$/.test(value);
}

function isBackendUnavailable(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return error instanceof Error && /Social request failed \((?:404|5\d\d)\)\./.test(error.message);
}

function getSessionPassword(): string {
  const password = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
  if (!password) throw new Error('Unlock your Civic identity to use social features.');
  return password;
}

async function persistDirectMessages(peerId: string, messages: DirectMessage[]): Promise<void> {
  const password = getSessionPassword();
  await Promise.all(messages.map(async message => {
    const queuedEnvelope = message.deliveryStatus === 'queued'
      ? await getLocalRecord<CivicP2PDirectMessage>('direct-message-outbox', `${peerId}:${message.id}`)
      : null;
    const stored: StoredDirectMessage = {
      id: message.id,
      senderId: message.senderId,
      senderName: message.senderName,
      peerId,
      createdAt: message.createdAt,
      expiresAt: message.expiresAt,
      deliveryStatus: message.deliveryStatus === 'queued' && !queuedEnvelope ? 'sent' : message.deliveryStatus,
      encryptedContent: await encryptWithPassword(message.content, password)
    };
    await saveLocalRecord('direct-message', `${peerId}:${message.id}`, stored);
  }));
}

async function loadDirectMessages(peerId: string): Promise<DirectMessage[]> {
  const password = getSessionPassword();
  const records = await listLocalRecords<StoredDirectMessage>('direct-message');
  const messages = await Promise.all(records
    .filter(record => record.value.peerId === peerId)
    .map(async ({ value }) => ({
      id: value.id,
      senderId: value.senderId,
      senderName: value.senderName,
      content: await decryptWithPassword(value.encryptedContent, password),
      createdAt: value.createdAt,
      expiresAt: value.expiresAt,
      deliveryStatus: value.deliveryStatus
    })));
  return messages.sort((left, right) => left.createdAt - right.createdAt);
}

function publishReceivedDirectMessage(peerId: string, message: DirectMessage) {
  const subscribers = directMessageSubscribers.get(peerId);
  subscribers?.forEach(subscriber => subscriber(message));
}

function isP2PDirectMessage(value: unknown): value is CivicP2PDirectMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Partial<CivicP2PDirectMessage>;
  return message.type === 'civic_direct_message_v1' &&
    typeof message.id === 'string' && message.id.length >= 8 && message.id.length <= 64 &&
    typeof message.senderId === 'string' && /^did:civic:[0-9a-f]{32}$/.test(message.senderId) &&
    typeof message.senderName === 'string' && message.senderName.length > 0 && message.senderName.length <= 48 &&
    typeof message.recipientId === 'string' && /^did:civic:[0-9a-f]{32}$/.test(message.recipientId) &&
    typeof message.createdAt === 'number' && Number.isFinite(message.createdAt) &&
    typeof message.expiresAt === 'number' && Number.isFinite(message.expiresAt) &&
    !!message.envelope && isBase64Url(message.envelope.ciphertext, 22, 8192) &&
    isBase64Url(message.envelope.iv, 16, 16) &&
    !!message.envelope.senderPublicKey && message.envelope.senderPublicKey.kty === 'EC' &&
    message.envelope.senderPublicKey.crv === 'P-256' &&
    typeof message.identityPublicKey === 'string' && /^[0-9a-f]{64}$/.test(message.identityPublicKey) &&
    typeof message.signature === 'string' && /^[0-9a-f]{128}$/.test(message.signature);
}

async function receiveP2PDirectMessage(value: unknown): Promise<unknown> {
  if (!isP2PDirectMessage(value) || Math.abs(Date.now() - value.createdAt) > 5 * 60 * 1000 ||
      value.expiresAt <= Date.now() || value.expiresAt > value.createdAt + 7 * 24 * 60 * 60 * 1000) {
    return { accepted: false };
  }
  const password = getSessionPassword();
  const identity = await CivicIdentity.restore(password);
  if (!identity || identity.did !== value.recipientId || identity.did === value.senderId) return { accepted: false };
  const friendIds = JSON.parse(localStorage.getItem(`civicverse:friend_civic_ids:${identity.did}`) || '[]') as unknown;
  if (!Array.isArray(friendIds) || !friendIds.includes(value.senderId)) return { accepted: false };

  const expectedSenderId = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(value.identityPublicKey))).slice(0, 32)}`;
  if (expectedSenderId !== value.senderId) return { accepted: false };
  const { signature, ...signedPayload } = value;
  const signatureValid = await ed25519.verifyAsync(
    hexToBytes(signature),
    new TextEncoder().encode(canonicalize(signedPayload)),
    hexToBytes(value.identityPublicKey)
  );
  if (!signatureValid) return { accepted: false };

  const peer = getCivicSocialPeer(value.senderId);
  if (peer && (peer.identityPublicKey !== value.identityPublicKey ||
      peer.encryptionPublicKey && canonicalize(peer.encryptionPublicKey) !== canonicalize(value.envelope.senderPublicKey))) {
    return { accepted: false };
  }
  const keys = await getP256IdentityKeyPairs(password);
  const key = await directMessageKey(value.envelope.senderPublicKey, keys.encryption);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decodeBase64Url(value.envelope.iv) },
    key,
    decodeBase64Url(value.envelope.ciphertext)
  );
  const message: DirectMessage = {
    id: value.id,
    senderId: value.senderId,
    senderName: value.senderName,
    content: new TextDecoder().decode(plaintext),
    createdAt: value.createdAt,
    expiresAt: value.expiresAt
  };
  await persistDirectMessages(value.senderId, [message]);
  publishReceivedDirectMessage(value.senderId, message);
  return { accepted: true, messageId: message.id };
}

registerCivicDirectMessageHandler(receiveP2PDirectMessage);

async function directMessageKey(remoteJwk: JsonWebKey, pair: CryptoKeyPair) {
  const remoteKey = await crypto.subtle.importKey('jwk', remoteJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: remoteKey }, pair.privateKey,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function verifiedFriendKey(peerId: string, localId: string): Promise<JsonWebKey> {
  const cached = await getLocalRecord<StoredPeerEncryptionKey>('friend-encryption-key', peerId);
  if (cached?.presence.civicId === peerId && cached.presence.encryptionPublicKey &&
      await verifyCivicPresenceIdentity(cached.presence)) {
    return cached.presence.encryptionPublicKey;
  }
  const response = await signedRequest<{ publicKey: JsonWebKey; identityPublicKey: string; signature: string; signedPayload: Record<string, unknown> }>(
    '/messages/key/poll', 'POST', { type: 'direct_message_key_poll', peerId }
  );
  const identityKey = hexToBytes(response.identityPublicKey);
  const did = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(response.identityPublicKey))).slice(0, 32)}`;
  const signed = await ed25519.verifyAsync(
    hexToBytes(response.signature),
    new TextEncoder().encode(canonicalize(response.signedPayload)),
    identityKey
  );
  if (!signed || did !== peerId || response.signedPayload.actorId !== peerId || response.signedPayload.peerId !== localId ||
      response.signedPayload.type !== 'direct_message_key' || canonicalize(response.signedPayload.publicKey) !== canonicalize(response.publicKey)) {
    throw new Error('The friend’s private-message key could not be verified.');
  }
  return response.publicKey;
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function signedRequest<T>(path: string, method: 'PUT' | 'POST', payload: Record<string, unknown>): Promise<T> {
  const password = getSessionPassword();
  const identity = await CivicIdentity.restore(password);
  if (!identity) throw new Error('Could not restore the Civic identity for signing.');
  const signedPayload = {
    ...payload,
    actorId: identity.did,
    actorUsername: identity.username || 'Citizen',
    timestamp: Date.now(),
    nonce: crypto.randomUUID()
  };
  const signature = await identity.signMessage(canonicalize(signedPayload));
  const response = await fetch(`/api/social${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: signedPayload, publicKey: identity.publicKey, signature })
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `Social request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`/api/social${path}`);
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `Social request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

type SocialRelationship = { type: 'follow' | 'friend'; actorId: string; targetId: string; status: 'pending' | 'accepted' | 'removed' };

function isSocialPost(value: unknown): value is SocialPost {
  if (!value || typeof value !== 'object') return false;
  const post = value as Partial<SocialPost>;
  return typeof post.id === 'string' && typeof post.authorId === 'string' &&
    typeof post.content === 'string' && post.content.length <= 2000 &&
    typeof post.createdAt === 'number' && Number.isFinite(post.createdAt) &&
    !!post.reactions && typeof post.reactions === 'object' &&
    (!post.media || (typeof post.media.name === 'string' && typeof post.media.mimeType === 'string'));
}

function isSocialGroup(value: unknown): value is SocialGroup {
  if (!value || typeof value !== 'object') return false;
  const group = value as Partial<SocialGroup>;
  return typeof group.id === 'string' && typeof group.name === 'string' &&
    typeof group.description === 'string' && typeof group.ownerId === 'string' &&
    Array.isArray(group.memberIds) && group.memberIds.every(member => typeof member === 'string') &&
    typeof group.createdAt === 'number' && Number.isFinite(group.createdAt);
}

function isSocialProfile(value: unknown): value is SocialProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<SocialProfile>;
  const character = profile.character;
  const validCharacter = character === undefined || character === null || (!!character &&
    /^#[0-9a-f]{6}$/i.test(character.skinColor) &&
    /^#[0-9a-f]{6}$/i.test(character.hairColor) &&
    /^#[0-9a-f]{6}$/i.test(character.shirtColor) &&
    /^#[0-9a-f]{6}$/i.test(character.pantsColor) &&
    /^#[0-9a-f]{6}$/i.test(character.shoesColor) &&
    ['short', 'long', 'mohawk', 'bald', 'ponytail', 'curly', 'braids'].includes(character.hairStyle) &&
    ['none', 'glasses', 'headband', 'mask'].includes(character.accessory) &&
    (character.piercings === undefined || (
      typeof character.piercings === 'object' &&
      character.piercings !== null &&
      ['septum', 'snakebites', 'monroe', 'ears'].every(piercing =>
        typeof character.piercings?.[piercing as keyof NonNullable<typeof character.piercings>] === 'boolean'
      )
    )) &&
    ['slim', 'athletic', 'heavy'].includes(character.bodyType) &&
    (!character.presentation || ['masculine', 'feminine'].includes(character.presentation)) &&
    (!character.outfit || ['streetwear', 'armor', 'formal', 'casual', 'cyberpunk', 'explorer', 'ceremonial', 'robot'].includes(character.outfit)));
  return typeof profile.civicId === 'string' && typeof profile.username === 'string' &&
    typeof profile.about === 'string' && typeof profile.status === 'string' &&
    ['nebula', 'aurora', 'sunset', 'ocean', 'synthwave', 'forest'].includes(String(profile.theme)) &&
    ['sparkle', 'comet', 'crosshair', 'none'].includes(String(profile.cursor)) &&
    ['none', 'stars', 'aurora', 'glow'].includes(String(profile.effect)) &&
    typeof profile.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(profile.backgroundColor) &&
    validCharacter &&
    typeof profile.updatedAt === 'number' && Number.isFinite(profile.updatedAt);
}

function isStorefrontSign(value: unknown): value is StorefrontSign {
  if (!value || typeof value !== 'object') return false;
  const sign = value as Partial<StorefrontSign>;
  return typeof sign.civicId === 'string' && typeof sign.banner === 'string' &&
    typeof sign.style === 'string' && typeof sign.updatedAt === 'number' && Number.isFinite(sign.updatedAt);
}

function localRelationships(events: Awaited<ReturnType<typeof getLocalSocialEvents>>): SocialRelationship[] {
  const latest = new Map<string, { relationship: SocialRelationship; timestamp: number }>();
  for (const event of events) {
    if (event.kind !== 'relationship') continue;
    const relationship = event.payload.relationship as SocialRelationship;
    const pair = [relationship.actorId, relationship.targetId].sort().join(':');
    const key = `${relationship.type}:${pair}`;
    const previous = latest.get(key);
    if (!previous || event.timestamp >= previous.timestamp) latest.set(key, { relationship, timestamp: event.timestamp });
  }
  return Array.from(latest.values(), record => record.relationship);
}

function localPosts(events: Awaited<ReturnType<typeof getLocalSocialEvents>>, authorId?: string): SocialPost[] {
  const postsById = new Map<string, SocialPost>();
  for (const event of events) {
    if (event.kind !== 'post') continue;
    const post = event.payload.post;
    if (!isSocialPost(post)) continue;
    if (authorId && post.authorId !== authorId) continue;
    postsById.set(post.id, {
      id: post.id,
      kind: post.kind,
      authorId: post.authorId,
      authorName: post.authorName,
      content: post.content,
      media: post.media,
      createdAt: post.createdAt,
      reactions: { ...post.reactions }
    });
  }
  for (const event of events) {
    if (event.kind !== 'reaction') continue;
    const { actorId, postId, reaction } = event.payload as { actorId: string; postId: string; reaction: 'like' | 'dislike' | 'remove' };
    const post = postsById.get(postId);
    if (!post) continue;
    if (reaction === 'remove') delete post.reactions[actorId];
    else post.reactions[actorId] = reaction;
  }
  return Array.from(postsById.values()).sort((left, right) => right.createdAt - left.createdAt);
}

function localGroups(events: Awaited<ReturnType<typeof getLocalSocialEvents>>): SocialGroup[] {
  const groups = new Map<string, SocialGroup>();
  for (const event of events) {
    if (event.kind === 'group') {
      const group = event.payload.group;
      if (!isSocialGroup(group)) continue;
      groups.set(group.id, group);
    }
  }
  return Array.from(groups.values()).sort((left, right) => right.createdAt - left.createdAt);
}

function localProfile(events: Awaited<ReturnType<typeof getLocalSocialEvents>>, civicId: string): SocialProfile | null {
  const event = events.filter(candidate => candidate.kind === 'profile' && candidate.actorId === civicId)
    .sort((left, right) => right.timestamp - left.timestamp)[0];
  return event && isSocialProfile(event.payload.profile) ? event.payload.profile : null;
}

function localStorefront(events: Awaited<ReturnType<typeof getLocalSocialEvents>>, civicId: string): StorefrontSign | null {
  const event = events.filter(candidate => candidate.kind === 'storefront' && candidate.actorId === civicId)
    .sort((left, right) => right.timestamp - left.timestamp)[0];
  return event && isStorefrontSign(event.payload.storefront) ? event.payload.storefront : null;
}

async function localFeed(viewerId: string): Promise<SocialFeed> {
  const events = await getLocalSocialEvents();
  const relationships = localRelationships(events).filter(row => row.status === 'accepted');
  const visibleAuthors = new Set([viewerId]);
  relationships.forEach(row => {
    if (row.type === 'follow' && row.actorId === viewerId) visibleAuthors.add(row.targetId);
    if (row.type === 'friend' && (row.actorId === viewerId || row.targetId === viewerId)) {
      visibleAuthors.add(row.actorId === viewerId ? row.targetId : row.actorId);
    }
  });
  return {
    posts: localPosts(events).filter(post => visibleAuthors.has(post.authorId)),
    groups: localGroups(events)
  };
}

async function publishLocalEvent(kind: Parameters<typeof publishSocialEvent>[0], payload: Record<string, unknown>): Promise<void> {
  await publishSocialEvent(kind, payload);
}

export const socialService = {
  profile: async (civicId: string) => {
    try {
      return await get<{ profile: SocialProfile; posts: SocialPost[]; followerCount: number; followingCount: number }>(`/profiles/${encodeURIComponent(civicId)}`);
    } catch (error) {
      if (!isBackendUnavailable(error) && !(error instanceof Error && error.message === 'profile_not_found')) throw error;
      const events = await getLocalSocialEvents();
      const profile = localProfile(events, civicId) || {
        civicId, username: civicId, about: '', status: '', theme: 'nebula' as const,
        cursor: 'sparkle' as const, effect: 'none' as const, backgroundColor: '#080b18', character: null, updatedAt: Date.now()
      };
      if (profile.username === civicId) {
        const password = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
        const identity = password ? await CivicIdentity.restore(password) : null;
        if (identity?.did === civicId) profile.username = identity.username || civicId;
      }
      const relationships = localRelationships(events).filter(row => row.status === 'accepted' && row.type === 'follow');
      return {
        profile,
        posts: localPosts(events, civicId),
        followerCount: relationships.filter(row => row.targetId === civicId).length,
        followingCount: relationships.filter(row => row.actorId === civicId).length
      };
    }
  },
  storefront: async (civicId: string) => {
    try { return await get<StorefrontSign | null>(`/storefront/${encodeURIComponent(civicId)}`); }
    catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      return localStorefront(await getLocalSocialEvents(), civicId);
    }
  },
  saveStorefront: async (user: CivicUser, banner: string, style: StorefrontSignStyle) => {
    const storefront = { civicId: user.civicId, banner: banner.slice(0, 80), style, updatedAt: Date.now() };
    try {
      const saved = await signedRequest<StorefrontSign>(`/storefront/${encodeURIComponent(user.civicId)}`, 'PUT', { type: 'storefront', banner, style });
      void publishLocalEvent('storefront', { storefront: saved }).catch(error => console.error('[Social] Could not sync saved storefront locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      await publishLocalEvent('storefront', { storefront });
      return storefront;
    }
  },
  search: async (query: string) => {
    try { return await get<SocialProfile[]>(`/search?q=${encodeURIComponent(query)}`); }
    catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      const normalized = query.trim().toLowerCase();
      const events = await getLocalSocialEvents('profile');
      const profiles = new Map<string, SocialProfile>();
      events.forEach(event => {
        if (isSocialProfile(event.payload.profile)) profiles.set(event.actorId, event.payload.profile);
      });
      return Array.from(profiles.values()).filter(profile =>
        profile.username.toLowerCase().includes(normalized) || profile.civicId.toLowerCase().includes(normalized)
      ).slice(0, 30);
    }
  },
  feed: async (viewerId: string) => {
    try { return await get<SocialFeed>(`/feed?viewerId=${encodeURIComponent(viewerId)}`); }
    catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      return localFeed(viewerId);
    }
  },
  groups: async () => {
    try { return await get<SocialGroup[]>('/groups'); }
    catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      return localGroups(await getLocalSocialEvents());
    }
  },
  relationships: async (viewerId: string) => {
    try { return await get<SocialRelationship[]>(`/relationships?viewerId=${encodeURIComponent(viewerId)}`); }
    catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      return localRelationships(await getLocalSocialEvents()).filter(row => row.actorId === viewerId || row.targetId === viewerId);
    }
  },
  saveProfile: async (user: CivicUser, profile: Pick<SocialProfile, 'about' | 'status' | 'theme' | 'cursor' | 'effect' | 'backgroundColor'>) => {
    const local: SocialProfile = {
      civicId: user.civicId, username: user.username, ...profile, character: user.character, updatedAt: Date.now()
    };
    try {
      const saved = await signedRequest<SocialProfile>(`/profiles/${encodeURIComponent(user.civicId)}`, 'PUT', {
        type: 'profile',
        profile: { username: user.username, ...profile, character: user.character }
      });
      void publishLocalEvent('profile', { profile: saved }).catch(error => console.error('[Social] Could not sync saved profile locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      await publishLocalEvent('profile', { profile: local });
      return local;
    }
  },
  follow: async (targetId: string, relationshipType: 'follow' | 'friend', operation: 'request' | 'accept' | 'remove') => {
    const identity = await CivicIdentity.restore(getSessionPassword());
    if (!identity || !/^did:civic:[0-9a-f]{32}$/.test(targetId) || identity.did === targetId) {
      throw new Error('Choose a valid, different CivicID for this connection.');
    }
    const relationship: SocialRelationship = {
      type: relationshipType,
      actorId: identity.did,
      targetId,
      status: operation === 'remove' ? 'removed' : operation === 'accept' || relationshipType === 'follow' ? 'accepted' : 'pending'
    };
    try {
      const saved = await signedRequest<{ saved: boolean }>('/relationships', 'POST', { relationshipType, operation, targetId });
      void publishLocalEvent('relationship', { relationship: { ...relationship, status: operation === 'accept' ? 'accepted' : relationship.status } })
        .catch(error => console.error('[Social] Could not sync a saved connection locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      await publishLocalEvent('relationship', { relationship });
      return { saved: true };
    }
  },
  publishDirectMessageKey: async (peerId: string, publicKey: JsonWebKey) => {
    try {
      return await signedRequest<{ published: boolean }>('/messages/key', 'POST', { type: 'direct_message_key', peerId, publicKey });
    } catch (error) {
      if (isBackendUnavailable(error)) return { published: false };
      throw error;
    }
  },
  sendDirectMessage: async (recipientId: string, content: string, pair: CryptoKeyPair, localId: string) => {
    const peer = getCivicSocialPeer(recipientId);
    const remotePublicKey = peer?.encryptionPublicKey || await verifiedFriendKey(recipientId, localId);
    const key = await directMessageKey(remotePublicKey, pair);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(content));
    const senderPublicKey = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const messageId = crypto.randomUUID();
    const createdAt = Date.now();
    const expiresAt = createdAt + 7 * 24 * 60 * 60 * 1000;
    const password = getSessionPassword();
    const identity = await CivicIdentity.restore(password);
    if (!identity || identity.did !== localId) throw new Error('Could not restore the Civic identity for private messaging.');
    const unsignedMessage = {
      type: 'civic_direct_message_v1' as const,
      id: messageId,
      senderId: identity.did,
      senderName: identity.username || 'Citizen',
      recipientId,
      createdAt,
      expiresAt,
      envelope: { ciphertext: encodeBase64Url(new Uint8Array(ciphertext)), iv: encodeBase64Url(iv), senderPublicKey },
      identityPublicKey: identity.publicKey
    };
    const p2pMessage = {
      ...unsignedMessage,
      signature: await identity.signMessage(canonicalize(unsignedMessage))
    };
    try {
      const delivery = await sendCivicDirectMessage(recipientId, p2pMessage) as { accepted?: boolean } | null;
      if (delivery?.accepted) return { queued: true, messageId, expiresAt, transport: 'p2p' as const };
    } catch (error) {
      console.warn('[Social] P2P direct delivery failed; trying the encrypted mailbox.', error);
    }
    try {
      return {
        ...await signedRequest<{ queued: boolean; messageId: string; expiresAt: number }>('/messages/send', 'POST', {
          type: 'direct_message', recipientId, messageId,
          envelope: p2pMessage.envelope
        }),
        transport: 'mailbox' as const
      };
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      const friendIds = JSON.parse(localStorage.getItem(`civicverse:friend_civic_ids:${localId}`) || '[]') as unknown;
      if (!Array.isArray(friendIds) || !friendIds.includes(recipientId)) {
        throw new Error('Offline messages can only be queued for a friend accepted on this device.');
      }
      await saveLocalRecord('direct-message-outbox', `${recipientId}:${messageId}`, p2pMessage);
      return { queued: true, messageId, expiresAt, transport: 'outbox' as const };
    }
  },
  cachePeerEncryptionKey: async (presence: CivicPresenceRecord) => {
    if (!presence.encryptionPublicKey || !await verifyCivicPresenceIdentity(presence)) {
      throw new Error('The peer encryption key is not backed by a valid CivicID signature.');
    }
    await saveLocalRecord('friend-encryption-key', presence.civicId, { presence } satisfies StoredPeerEncryptionKey);
  },
  flushDirectMessageOutbox: async (recipientId?: string) => {
    const records = await listLocalRecords<CivicP2PDirectMessage>('direct-message-outbox');
    let delivered = 0;
    for (const { id, value: message } of records) {
      if (recipientId && message.recipientId !== recipientId) continue;
      if (flushingDirectMessageIds.has(id)) continue;
      flushingDirectMessageIds.add(id);
      try {
        if (message.expiresAt <= Date.now()) {
          await deleteLocalRecord('direct-message-outbox', id);
          const history = await getLocalRecord<StoredDirectMessage>('direct-message', id);
          if (history) await saveLocalRecord('direct-message', id, { ...history, deliveryStatus: 'expired' });
          continue;
        }
        const result = await sendCivicDirectMessage(message.recipientId, message) as { accepted?: boolean } | null;
        if (!result?.accepted) continue;
        await deleteLocalRecord('direct-message-outbox', id);
        const history = await getLocalRecord<StoredDirectMessage>('direct-message', id);
        if (history) await saveLocalRecord('direct-message', id, { ...history, deliveryStatus: 'sent' });
        delivered += 1;
      } catch (error) {
        if (!(error instanceof Error && error.message.includes('not online'))) {
          console.warn('[Social] A queued private message remains pending.', error);
        }
      } finally {
        flushingDirectMessageIds.delete(id);
      }
    }
    return delivered;
  },
  pollDirectMessages: async (senderId: string, pair: CryptoKeyPair, localId: string) => {
    let result: { messages: EncryptedDirectMessage[] };
    try {
      result = await signedRequest<{ messages: EncryptedDirectMessage[] }>('/messages/poll', 'POST', { type: 'direct_message_poll', senderId });
    } catch (error) {
      if (isBackendUnavailable(error)) return { messages: [] as DirectMessage[] };
      throw error;
    }
    if (!result.messages.length) return { messages: [] as DirectMessage[] };
    const senderPublicKey = await verifiedFriendKey(senderId, localId);
    const messages = await Promise.all(result.messages.map(async message => {
      if (canonicalize(message.envelope.senderPublicKey) !== canonicalize(senderPublicKey)) {
        throw new Error('A private message did not match the friend’s signed session key.');
      }
      const key = await directMessageKey(message.envelope.senderPublicKey, pair);
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decodeBase64Url(message.envelope.iv) }, key, decodeBase64Url(message.envelope.ciphertext));
      return { id: message.id, senderId: message.senderId, senderName: message.senderName,
        content: new TextDecoder().decode(plaintext), createdAt: message.createdAt, expiresAt: message.expiresAt };
    }));
    await persistDirectMessages(senderId, messages);
    await signedRequest<{ acknowledged: number }>('/messages/ack', 'POST', {
      type: 'direct_message_ack',
      senderId,
      messageIds: messages.map(message => message.id)
    });
    return { messages };
  },
  loadDirectMessageKeyPair: async () => {
    const keys = await getP256IdentityKeyPairs(getSessionPassword());
    return keys.encryption;
  },
  loadDirectMessageHistory: loadDirectMessages,
  saveDirectMessageHistory: (peerId: string, message: DirectMessage) => persistDirectMessages(peerId, [message]),
  subscribeDirectMessages: (peerId: string, subscriber: (message: DirectMessage) => void) => {
    const subscribers = directMessageSubscribers.get(peerId) || new Set<(message: DirectMessage) => void>();
    subscribers.add(subscriber);
    directMessageSubscribers.set(peerId, subscribers);
    return () => {
      subscribers.delete(subscriber);
      if (!subscribers.size) directMessageSubscribers.delete(peerId);
    };
  },
  post: async (content: string, media: { name: string; mimeType: string; dataUrl: string } | null) => {
    try {
      const saved = await signedRequest<SocialPost>('/posts', 'POST', { type: 'post', content, media });
      const meshPost: SocialPost = {
        ...saved,
        media: null
      };
      void publishLocalEvent('post', { post: meshPost }).catch(error => console.error('[Social] Could not sync a published post locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      if (media) throw new Error('Media posts need a backend media host; text posts remain available offline.');
      const identity = await CivicIdentity.restore(getSessionPassword());
      if (!identity) throw new Error('Could not restore the Civic identity to create a post.');
      const post: SocialPost = {
        id: crypto.randomUUID(),
        kind: 'post',
        authorId: identity.did,
        authorName: identity.username || 'Citizen',
        content: content.trim().slice(0, 2000),
        media: null,
        createdAt: Date.now(),
        reactions: {}
      };
      await publishLocalEvent('post', { post });
      return post;
    }
  },
  react: async (postId: string, reaction: 'like' | 'dislike' | 'remove') => {
    try {
      const saved = await signedRequest<SocialPost>('/reactions', 'POST', { type: 'reaction', postId, reaction });
      const identity = await CivicIdentity.restore(getSessionPassword());
      if (!identity) throw new Error('Could not restore the Civic identity to sign this reaction.');
      void publishLocalEvent('reaction', { actorId: identity.did, postId, reaction })
        .catch(error => console.error('[Social] Could not sync a reaction locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      const identity = await CivicIdentity.restore(getSessionPassword());
      if (!identity) throw new Error('Could not restore the Civic identity to react to a post.');
      if (!localPosts(await getLocalSocialEvents()).some(post => post.id === postId)) {
        throw new Error('This post is not in the local social cache; reconnect before reacting.');
      }
      await publishLocalEvent('reaction', { actorId: identity.did, postId, reaction });
      return { postId, reaction, actorId: identity.did };
    }
  },
  group: async (operation: 'create' | 'join' | 'leave', details: { name?: string; description?: string; groupId?: string }) => {
    try {
      const saved = await signedRequest<SocialGroup>('/groups', 'POST', { type: 'group', operation, ...details });
      void publishLocalEvent('group', { group: saved }).catch(error => console.error('[Social] Could not sync a group update locally.', error));
      return saved;
    } catch (error) {
      if (!isBackendUnavailable(error)) throw error;
      const identity = await CivicIdentity.restore(getSessionPassword());
      if (!identity) throw new Error('Could not restore the Civic identity to update a group.');
      const groups = localGroups(await getLocalSocialEvents());
      let group: SocialGroup;
      if (operation === 'create') {
        const name = details.name?.trim();
        if (!name || name.length < 2 || name.length > 48) throw new Error('Group names must be between 2 and 48 characters.');
        group = {
          id: crypto.randomUUID(), name, description: (details.description || '').trim().slice(0, 280),
          ownerId: identity.did, memberIds: [identity.did], createdAt: Date.now()
        };
      } else {
        group = groups.find(candidate => candidate.id === details.groupId)!;
        if (!group) throw new Error('This group is not in the local social cache; reconnect before changing membership.');
        const members = new Set(group.memberIds);
        if (operation === 'join') members.add(identity.did);
        else members.delete(identity.did);
        group = { ...group, memberIds: Array.from(members) };
      }
      await publishLocalEvent('group', { group });
      return group;
    }
  },
  syncMesh: syncLocalSocialEvents,
  subscribe: (onUpdate: () => void) => {
    const stream = new EventSource('/api/social/stream');
    stream.addEventListener('feed_update', onUpdate);
    const unsubscribeLocal = subscribeLocalSocialChanges(onUpdate);
    return () => {
      stream.close();
      unsubscribeLocal();
    };
  }
};
