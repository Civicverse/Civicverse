import * as ed25519 from '@noble/ed25519';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import CivicIdentity from '../lib/civicIdentity';
import { deleteLocalRecord, listLocalRecords, saveLocalRecord } from '../lib/civicVaultStore';
import {
  CivicSocialEvent,
  CivicSocialEventKind,
  CivicSocialJsonValue,
  CivicSocialSnapshot,
  publishCivicSocialEvent,
  publishCivicSocialSnapshot,
  subscribeCivicSocialEvents,
  subscribeCivicSocialSnapshots
} from './socialMesh';

const LOCAL_EVENT_LIMIT = 500;
const socialChangeListeners = new Set<() => void>();

function canonicalize(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sessionPassword(): string {
  const password = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session');
  if (!password) throw new Error('Unlock your Civic identity to use social features.');
  return password;
}

function isCivicId(value: unknown): value is string {
  return typeof value === 'string' && /^did:civic:[0-9a-f]{32}$/.test(value);
}

function isSocialEvent(value: unknown): value is CivicSocialEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<CivicSocialEvent>;
  if (
    event.type !== 'civic_social_event_v1' ||
    typeof event.eventId !== 'string' || event.eventId.length < 8 || event.eventId.length > 80 ||
    !['profile', 'relationship', 'post', 'reaction', 'group', 'storefront'].includes(event.kind || '') ||
    !isCivicId(event.actorId) ||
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

function validPayload(event: CivicSocialEvent): boolean {
  const payload = event.payload;
  switch (event.kind) {
    case 'profile': {
      const profile = payload.profile as Record<string, unknown> | undefined;
      return !!profile && profile.civicId === event.actorId &&
        typeof profile.username === 'string' && profile.username.length <= 48 &&
        typeof profile.about === 'string' && profile.about.length <= 500 &&
        typeof profile.status === 'string' && profile.status.length <= 160;
    }
    case 'storefront': {
      const sign = payload.storefront as Record<string, unknown> | undefined;
      return !!sign && sign.civicId === event.actorId &&
        typeof sign.banner === 'string' && sign.banner.length <= 80 &&
        ['neon', 'marquee', 'scanline', 'rainbow', 'glitch'].includes(String(sign.style));
    }
    case 'relationship': {
      const relationship = payload.relationship as Record<string, unknown> | undefined;
      return !!relationship && relationship.actorId === event.actorId && isCivicId(relationship.targetId) &&
        relationship.targetId !== event.actorId &&
        ['follow', 'friend'].includes(String(relationship.type)) &&
        ['pending', 'accepted', 'removed'].includes(String(relationship.status));
    }
    case 'post': {
      const post = payload.post as Record<string, unknown> | undefined;
      return !!post && post.authorId === event.actorId &&
        typeof post.id === 'string' && post.id.length <= 80 &&
        typeof post.content === 'string' && post.content.length <= 2000 &&
        typeof post.createdAt === 'number' && Number.isFinite(post.createdAt);
    }
    case 'reaction':
      return isCivicId(payload.actorId) && payload.actorId === event.actorId &&
        typeof payload.postId === 'string' && payload.postId.length <= 80 &&
        ['like', 'dislike', 'remove'].includes(String(payload.reaction));
    case 'group': {
      const group = payload.group as Record<string, unknown> | undefined;
      return !!group && typeof group.id === 'string' && group.id.length <= 80 &&
        typeof group.name === 'string' && group.name.length >= 2 && group.name.length <= 48 &&
        typeof group.description === 'string' && group.description.length <= 280 &&
        isCivicId(group.ownerId) && Array.isArray(group.memberIds) &&
        group.memberIds.length <= 1000 && group.memberIds.every(isCivicId);
    }
  }
}

async function verifySocialEvent(event: unknown): Promise<boolean> {
  if (!isSocialEvent(event) || !validPayload(event)) return false;
  const expectedId = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(event.identityPublicKey))).slice(0, 32)}`;
  if (expectedId !== event.actorId) return false;
  const { signature, ...unsignedEvent } = event;
  return ed25519.verifyAsync(
    hexToBytes(signature),
    new TextEncoder().encode(canonicalize(unsignedEvent)),
    hexToBytes(event.identityPublicKey)
  );
}

function notifySocialChanges(): void {
  socialChangeListeners.forEach(listener => listener());
}

async function storeVerifiedEvent(event: CivicSocialEvent, notify = true): Promise<void> {
  await saveLocalRecord('social-event', event.eventId, event);
  const records = await listLocalRecords<CivicSocialEvent>('social-event');
  if (records.length > LOCAL_EVENT_LIMIT) {
    const oldest = records.sort((left, right) => left.updatedAt - right.updatedAt)
      .slice(0, records.length - LOCAL_EVENT_LIMIT);
    await Promise.all(oldest.map(record => deleteLocalRecord('social-event', record.id)));
  }
  if (notify) notifySocialChanges();
}

subscribeCivicSocialEvents(async event => {
  if (await verifySocialEvent(event)) await storeVerifiedEvent(event);
});

subscribeCivicSocialSnapshots(async (snapshot: CivicSocialSnapshot) => {
  const validEvents = await Promise.all(snapshot.events.map(async event =>
    await verifySocialEvent(event) ? event : null
  ));
  const events = validEvents.filter((event): event is CivicSocialEvent => event !== null);
  if (!events.length) return;
  await Promise.all(events.map(event => storeVerifiedEvent(event, false)));
  notifySocialChanges();
});

export async function publishSocialEvent(kind: CivicSocialEventKind, payload: Record<string, unknown>): Promise<CivicSocialEvent> {
  const identity = await CivicIdentity.restore(sessionPassword());
  if (!identity) throw new Error('Could not restore the Civic identity to sign this social update.');
  const serializedPayload = JSON.stringify(payload);
  if (!serializedPayload) throw new Error('The social update could not be serialized.');
  const unsignedEvent = {
    type: 'civic_social_event_v1' as const,
    eventId: crypto.randomUUID(),
    kind,
    actorId: identity.did,
    actorUsername: (identity.username || 'Citizen').slice(0, 48),
    timestamp: Date.now(),
    payload: JSON.parse(serializedPayload) as Record<string, CivicSocialJsonValue>,
    identityPublicKey: identity.publicKey
  };
  const event: CivicSocialEvent = {
    ...unsignedEvent,
    signature: await identity.signMessage(canonicalize(unsignedEvent))
  };
  if (!validPayload(event) || !isSocialEvent(event)) throw new Error('The social update does not match the Civicverse event format.');
  await storeVerifiedEvent(event);
  try {
    const published = await publishCivicSocialEvent(event);
    if (published) {
      const events = await getLocalSocialEvents();
      await publishCivicSocialSnapshot(events);
    }
  } catch (error) {
    throw new Error(`Saved locally, but social mesh sync failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  }
  return event;
}

export async function getLocalSocialEvents(kind?: CivicSocialEventKind): Promise<CivicSocialEvent[]> {
  const records = await listLocalRecords<CivicSocialEvent>('social-event');
  const verified = await Promise.all(records.map(async record =>
    await verifySocialEvent(record.value) ? record.value : null
  ));
  return verified
    .filter((event): event is CivicSocialEvent => event !== null && (!kind || event.kind === kind))
    .sort((left, right) => left.timestamp - right.timestamp);
}

export async function syncLocalSocialEvents(): Promise<void> {
  await publishCivicSocialSnapshot(await getLocalSocialEvents());
}

export function subscribeLocalSocialChanges(listener: () => void): () => void {
  socialChangeListeners.add(listener);
  return () => socialChangeListeners.delete(listener);
}
