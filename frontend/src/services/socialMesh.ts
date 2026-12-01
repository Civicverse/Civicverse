import { joinRoom, scale, type JsonValue } from 'trystero';
import * as ed25519 from '@noble/ed25519';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import CivicIdentity from '../lib/civicIdentity';
import { getP256IdentityKeyPairs } from '../lib/civicVaultStore';

const APP_ID = 'civicverse.github.io/civic-social';
const ROOM_ID = 'global-presence-v1';
const PRESENCE_NAMESPACE = 'civic-presence-v1';
const PRESENCE_FRESHNESS_MS = 120_000;

export interface CivicPresenceRecord {
  type: 'civic_presence_v1';
  civicId: string;
  username: string;
  lobbyId: string;
  lobbyName: string;
  timestamp: number;
  identityPublicKey: string;
  encryptionPublicKey?: JsonWebKey;
  signature: string;
}

export type CivicSocialEventKind = 'profile' | 'relationship' | 'post' | 'reaction' | 'group' | 'storefront';

export type CivicSocialJsonValue = null | boolean | number | string | CivicSocialJsonValue[] |
  { [key: string]: CivicSocialJsonValue };

export type CivicSocialEvent = {
  type: 'civic_social_event_v1';
  eventId: string;
  kind: CivicSocialEventKind;
  actorId: string;
  actorUsername: string;
  timestamp: number;
  payload: Record<string, CivicSocialJsonValue>;
  identityPublicKey: string;
  signature: string;
};

export type CivicSocialSnapshot = {
  type: 'civic_social_snapshot_v1';
  events: CivicSocialEvent[];
};

export interface CivicSocialMesh {
  publish: (lobbyId: string, lobbyName: string) => Promise<void>;
  publishSocialEvent: (event: CivicSocialEvent) => Promise<void>;
  publishSocialSnapshot: (events: CivicSocialEvent[]) => Promise<void>;
  close: () => Promise<void>;
}

export interface CivicOnlinePresence {
  userId: string;
  type: 'civic_presence_v1';
  civicId: string;
  username: string;
  lobbyId: string;
  lobbyName: string;
  timestamp: number;
  identityPublicKey: string;
  encryptionPublicKey?: JsonWebKey;
  signature: string;
}

type DirectMessageHandler = (message: unknown) => Promise<unknown>;
type SocialEventListener = (event: CivicSocialEvent) => void | Promise<void>;
type SocialSnapshotListener = (snapshot: CivicSocialSnapshot) => void | Promise<void>;

const directMessageHandlers = new Set<DirectMessageHandler>();
const livePeersByCivicId = new Map<string, CivicOnlinePresence>();
const directMessageSenders = new Set<(civicId: string, message: unknown) => Promise<unknown>>();
const socialEventListeners = new Set<SocialEventListener>();
const socialSnapshotListeners = new Set<SocialSnapshotListener>();
const socialEventPublishers = new Set<(event: CivicSocialEvent) => Promise<void>>();
const socialSnapshotPublishers = new Set<(events: CivicSocialEvent[]) => Promise<void>>();

export function getCivicSocialPeer(civicId: string): CivicOnlinePresence | null {
  return livePeersByCivicId.get(civicId) || null;
}

export function registerCivicDirectMessageHandler(handler: DirectMessageHandler): () => void {
  directMessageHandlers.add(handler);
  return () => directMessageHandlers.delete(handler);
}

export function subscribeCivicSocialEvents(listener: SocialEventListener): () => void {
  socialEventListeners.add(listener);
  return () => socialEventListeners.delete(listener);
}

export function subscribeCivicSocialSnapshots(listener: SocialSnapshotListener): () => void {
  socialSnapshotListeners.add(listener);
  return () => socialSnapshotListeners.delete(listener);
}

export async function publishCivicSocialEvent(event: CivicSocialEvent): Promise<boolean> {
  const publishers = [...socialEventPublishers];
  if (!publishers.length) return false;
  let lastError: unknown;
  for (const publish of publishers) {
    try {
      await publish(event);
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof Error) throw lastError;
  return false;
}

export async function publishCivicSocialSnapshot(events: CivicSocialEvent[]): Promise<boolean> {
  const publishers = [...socialSnapshotPublishers];
  if (!publishers.length) return false;
  let lastError: unknown;
  for (const publish of publishers) {
    try {
      await publish(events);
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof Error) throw lastError;
  return false;
}

export async function sendCivicDirectMessage(civicId: string, message: unknown): Promise<unknown | null> {
  if (!directMessageSenders.size) return null;
  let lastError: unknown;
  for (const send of directMessageSenders) {
    try {
      return await send(civicId, message);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof Error) throw lastError;
  throw new Error('No active social mesh could deliver this private message.');
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function isCivicPresenceRecord(value: unknown): value is CivicPresenceRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<CivicPresenceRecord>;
  return record.type === 'civic_presence_v1' &&
    typeof record.civicId === 'string' && /^did:civic:[0-9a-f]{32}$/.test(record.civicId) &&
    typeof record.username === 'string' && record.username.length > 0 && record.username.length <= 48 &&
    typeof record.lobbyId === 'string' && record.lobbyId.length > 0 && record.lobbyId.length <= 128 &&
    typeof record.lobbyName === 'string' && record.lobbyName.length > 0 && record.lobbyName.length <= 80 &&
    typeof record.timestamp === 'number' && Number.isFinite(record.timestamp) &&
    typeof record.identityPublicKey === 'string' && /^[0-9a-f]{64}$/.test(record.identityPublicKey) &&
    (!record.encryptionPublicKey || isP256PublicJwk(record.encryptionPublicKey)) &&
    typeof record.signature === 'string' && /^[0-9a-f]{128}$/.test(record.signature);
}

function isP256PublicJwk(value: unknown): value is JsonWebKey {
  if (!value || typeof value !== 'object') return false;
  const key = value as JsonWebKey;
  return key.kty === 'EC' && key.crv === 'P-256' &&
    typeof key.x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key.x) &&
    typeof key.y === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key.y) &&
    !key.d;
}

function isCivicSocialEvent(value: unknown): value is CivicSocialEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<CivicSocialEvent>;
  if (
    event.type !== 'civic_social_event_v1' ||
    typeof event.eventId !== 'string' || event.eventId.length < 8 || event.eventId.length > 80 ||
    !['profile', 'relationship', 'post', 'reaction', 'group', 'storefront'].includes(event.kind || '') ||
    typeof event.actorId !== 'string' || !/^did:civic:[0-9a-f]{32}$/.test(event.actorId) ||
    typeof event.actorUsername !== 'string' || event.actorUsername.length < 1 || event.actorUsername.length > 48 ||
    typeof event.timestamp !== 'number' || !Number.isFinite(event.timestamp) ||
    !event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload) ||
    typeof event.identityPublicKey !== 'string' || !/^[0-9a-f]{64}$/.test(event.identityPublicKey) ||
    typeof event.signature !== 'string' || !/^[0-9a-f]{128}$/.test(event.signature)
  ) return false;
  try {
    return new TextEncoder().encode(JSON.stringify(event.payload)).length <= 16_000;
  } catch {
    return false;
  }
}

function isCivicSocialSnapshot(value: unknown): value is CivicSocialSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<CivicSocialSnapshot>;
  return snapshot.type === 'civic_social_snapshot_v1' &&
    Array.isArray(snapshot.events) &&
    snapshot.events.length <= 128 &&
    snapshot.events.every(isCivicSocialEvent);
}

export async function verifyCivicPresence(record: CivicPresenceRecord): Promise<boolean> {
  if (Math.abs(Date.now() - record.timestamp) > PRESENCE_FRESHNESS_MS) return false;
  return verifyCivicPresenceIdentity(record);
}

export async function verifyCivicPresenceIdentity(record: CivicPresenceRecord): Promise<boolean> {
  if (!isCivicPresenceRecord(record)) return false;
  const expectedDid = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(record.identityPublicKey))).slice(0, 32)}`;
  if (record.civicId !== expectedDid) return false;
  const { identityPublicKey, signature, ...signedPayload } = record;
  return ed25519.verifyAsync(
    hexToBytes(signature),
    new TextEncoder().encode(canonicalize(signedPayload)),
    hexToBytes(identityPublicKey)
  );
}

export async function connectCivicSocialMesh(
  civicId: string,
  username: string,
  initialLobbyId: string,
  initialLobbyName: string,
  onPresence: (presence: CivicOnlinePresence) => void,
  onLeave: (civicId: string) => void,
  onError: (error: Error) => void
): Promise<CivicSocialMesh> {
  await import('./social');
  const password = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
  if (!password) throw new Error('Unlock your Civic identity before joining the social mesh.');
  const identity = await CivicIdentity.restore(password);
  if (!identity || identity.did !== civicId) throw new Error('The active CivicID could not be verified for the social mesh.');
  const keys = await getP256IdentityKeyPairs(password);
  const encryptionPublicKey = await crypto.subtle.exportKey('jwk', keys.encryption.publicKey);

  const signPresence = async (lobbyId: string, lobbyName: string): Promise<CivicPresenceRecord> => {
    const signedPayload = {
      type: 'civic_presence_v1' as const,
      civicId,
      username: username.slice(0, 48),
      lobbyId: lobbyId.slice(0, 128),
      lobbyName: lobbyName.slice(0, 80),
      timestamp: Date.now(),
      encryptionPublicKey
    };
    return {
      ...signedPayload,
      identityPublicKey: identity.publicKey,
      signature: await identity.signMessage(canonicalize(signedPayload))
    };
  };

  const initialPresence = await signPresence(initialLobbyId, initialLobbyName);
  const room = joinRoom({ appId: APP_ID, use: [scale()] }, ROOM_ID);
  let closed = false;
  const userIdsByCivicId = new Map<string, Set<string>>();
  const civicIdsByUserId = new Map<string, string>();
  const directMessages = room.makeAction<JsonValue, JsonValue>('civic-direct-message-v1', { kind: 'request' });
  const socialEvents = room.makeAction<CivicSocialEvent>('civic-social-event-v1');
  const socialSnapshot = room.makeUserState<CivicSocialSnapshot>('civic-social-snapshot-v1', {
    type: 'civic_social_snapshot_v1',
    events: []
  }, {
    maxBytes: 65_536,
    validate: isCivicSocialSnapshot
  });
  const publishSocialEvent = async (event: CivicSocialEvent) => {
    if (closed) throw new Error('The social mesh connection is closed.');
    if (!isCivicSocialEvent(event)) throw new Error('The social event is malformed or too large to publish.');
    await socialEvents.send(event);
  };
  const publishSocialSnapshot = async (events: CivicSocialEvent[]) => {
    if (closed) throw new Error('The social mesh connection is closed.');
    const snapshotEvents = events.filter(isCivicSocialEvent).slice(-128);
    const snapshot: CivicSocialSnapshot = { type: 'civic_social_snapshot_v1', events: snapshotEvents };
    while (snapshot.events.length && new TextEncoder().encode(JSON.stringify(snapshot)).length > 60_000) {
      snapshot.events.shift();
    }
    await socialSnapshot.set(snapshot);
  };
  const sendToCivicId = async (targetCivicId: string, message: unknown) => {
    const userIds = userIdsByCivicId.get(targetCivicId);
    const targetUserId = userIds && [...userIds][0];
    if (!targetUserId) throw new Error('This friend is not online in the social mesh.');
    const data = JSON.parse(JSON.stringify(message)) as JsonValue;
    return directMessages.request(data, { target: targetUserId, timeoutMs: 5000 });
  };
  directMessageSenders.add(sendToCivicId);
  directMessages.onRequest(async message => {
    for (const handler of directMessageHandlers) {
      const result = await handler(message);
      if (result !== undefined) return JSON.parse(JSON.stringify(result)) as JsonValue;
    }
    return { accepted: false };
  });
  socialEventPublishers.add(publishSocialEvent);
  socialSnapshotPublishers.add(publishSocialSnapshot);
  socialEvents.onMessage((event: unknown) => {
    if (!isCivicSocialEvent(event)) {
      onError(new Error('The social mesh received a malformed or oversized social event.'));
      return;
    }
    for (const listener of socialEventListeners) {
      Promise.resolve(listener(event)).catch(error => {
        onError(error instanceof Error ? error : new Error('Could not process a social mesh event.'));
      });
    }
  });
  const unsubscribeSocialSnapshot = socialSnapshot.onChange((value, context) => {
    if (context.self || context.removed || closed) return;
    if (!isCivicSocialSnapshot(value)) {
      onError(new Error('The social mesh received a malformed social snapshot.'));
      return;
    }
    for (const listener of socialSnapshotListeners) {
      Promise.resolve(listener(value)).catch(error => {
        onError(error instanceof Error ? error : new Error('Could not process a social mesh snapshot.'));
      });
    }
  });
  const presence = room.makeUserState(PRESENCE_NAMESPACE, initialPresence, {
    maxBytes: 2048,
    validate: isCivicPresenceRecord
  });

  const removeUser = (userId: string) => {
    const departedCivicId = civicIdsByUserId.get(userId);
    civicIdsByUserId.delete(userId);
    if (!departedCivicId) return;
    const userIds = userIdsByCivicId.get(departedCivicId);
    userIds?.delete(userId);
    if (!userIds?.size) {
      userIdsByCivicId.delete(departedCivicId);
      livePeersByCivicId.delete(departedCivicId);
      onLeave(departedCivicId);
    }
  };

  const unsubscribeState = presence.onChange((value, context) => {
    if (context.self || closed) return;
    if (context.removed) {
      removeUser(context.userId);
      return;
    }
    if (!isCivicPresenceRecord(value)) {
      onError(new Error('The social mesh received a malformed CivicID presence record.'));
      return;
    }
    void verifyCivicPresence(value).then(valid => {
      if (!valid || closed) {
        if (!valid) onError(new Error('The social mesh rejected an invalid CivicID presence signature.'));
        return;
      }
      const previousCivicId = civicIdsByUserId.get(context.userId);
      if (previousCivicId && previousCivicId !== value.civicId) removeUser(context.userId);
      civicIdsByUserId.set(context.userId, value.civicId);
      const userIds = userIdsByCivicId.get(value.civicId) || new Set<string>();
      userIds.add(context.userId);
      userIdsByCivicId.set(value.civicId, userIds);
      const peerPresence: CivicOnlinePresence = {
        userId: context.userId,
        type: value.type,
        civicId: value.civicId,
        username: value.username,
        lobbyId: value.lobbyId,
        lobbyName: value.lobbyName,
        timestamp: value.timestamp,
        identityPublicKey: value.identityPublicKey,
        encryptionPublicKey: value.encryptionPublicKey,
        signature: value.signature
      };
      livePeersByCivicId.set(value.civicId, peerPresence);
      onPresence(peerPresence);
    }).catch(error => {
      onError(error instanceof Error ? error : new Error('Could not verify a social mesh presence record.'));
    });
  });

  const unsubscribeLeave = room.onUserLeave(({ userId }) => removeUser(userId));
  room.onError(error => onError(new Error(`Social mesh ${error.code}: ${error.message}`)));

  try {
    await room.ready;
  } catch (error) {
    closed = true;
    unsubscribeState();
    unsubscribeLeave();
    unsubscribeSocialSnapshot();
    socialEventPublishers.delete(publishSocialEvent);
    socialSnapshotPublishers.delete(publishSocialSnapshot);
    directMessageSenders.delete(sendToCivicId);
    await room.leave();
    throw error;
  }

  return {
    publish: async (lobbyId, lobbyName) => {
      if (closed) throw new Error('The social mesh connection is closed.');
      await presence.set(await signPresence(lobbyId, lobbyName));
    },
    publishSocialEvent,
    publishSocialSnapshot,
    close: async () => {
      if (closed) return;
      closed = true;
      unsubscribeState();
      unsubscribeLeave();
      unsubscribeSocialSnapshot();
      socialEventPublishers.delete(publishSocialEvent);
      socialSnapshotPublishers.delete(publishSocialSnapshot);
      directMessageSenders.delete(sendToCivicId);
      civicIdsByUserId.forEach(civicId => livePeersByCivicId.delete(civicId));
      await room.leave();
      civicIdsByUserId.forEach((_civicId, userId) => removeUser(userId));
    }
  };
}
