import { joinRoom } from 'trystero'
import * as ed25519 from '@noble/ed25519'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import CivicIdentity from '../lib/civicIdentity'
import { getVaultMediaFile, listVaultMedia, type StoredVaultMedia } from '../lib/civicVaultStore'

const APP_ID = 'civicverse.github.io/civic-social'
const ROOM_ID = 'global-vault-media-v1'
const STATE_NAMESPACE = 'vault-media-catalog-v1'
const RECORD_FRESHNESS_MS = 10 * 60 * 1000
const HEARTBEAT_FRESHNESS_MS = 2 * 60 * 1000
const MAX_CATALOG_BYTES = 60 * 1024
const ANNOUNCE_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev'
]

export interface VaultMediaAnnouncement {
  type: 'vault_media_v1'
  source: 'browser' | 'node'
  ownerId: string
  ownerName: string
  name: string
  mimeType: string
  size: number
  magnetURI: string
  timestamp: number
  publicKey: string
  signature: string
}

export interface VaultNodeHeartbeat {
  type: 'vault_node_heartbeat_v1'
  nodeId: string
  is247Node: true
  mediaCount: number
  timestamp: number
  publicKey: string
  signature: string
}

export interface VaultMediaMeshState {
  type: 'vault_media_mesh_state_v1'
  media: VaultMediaAnnouncement[]
  heartbeat: VaultNodeHeartbeat | null
}

export interface VaultMediaMesh {
  close: () => Promise<void>
}

interface SeededMedia {
  record: StoredVaultMedia
  torrent: { magnetURI: string; destroy: (callback?: (error?: Error) => void) => void }
  announcement: VaultMediaAnnouncement
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function isVaultMediaMeshState(value: unknown): value is VaultMediaMeshState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<VaultMediaMeshState>
  return state.type === 'vault_media_mesh_state_v1' &&
    Array.isArray(state.media) && state.media.length <= 128 &&
    (state.heartbeat === null || (typeof state.heartbeat === 'object' && state.heartbeat !== null))
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0))
}

function isValidAnnouncement(value: unknown): value is VaultMediaAnnouncement {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<VaultMediaAnnouncement>
  return record.type === 'vault_media_v1' &&
    (record.source === 'browser' || record.source === 'node') &&
    typeof record.ownerId === 'string' && record.ownerId.length <= 128 &&
    typeof record.ownerName === 'string' && record.ownerName.length <= 48 &&
    typeof record.name === 'string' && record.name.length <= 240 &&
    typeof record.mimeType === 'string' && record.mimeType.length <= 64 && /^(audio|video)\//.test(record.mimeType) &&
    typeof record.size === 'number' && Number.isSafeInteger(record.size) && record.size > 0 &&
    typeof record.magnetURI === 'string' && record.magnetURI.length <= 2048 &&
    record.magnetURI.startsWith('magnet:?xt=urn:btih:') &&
    typeof record.timestamp === 'number' && Number.isFinite(record.timestamp) &&
    typeof record.publicKey === 'string' && record.publicKey.length <= 256 &&
    typeof record.signature === 'string' && record.signature.length <= 256
}

async function verifyAnnouncement(record: VaultMediaAnnouncement): Promise<boolean> {
  if (Math.abs(Date.now() - record.timestamp) > RECORD_FRESHNESS_MS) return false
  const { signature, ...payload } = record

  if (record.source === 'browser') {
    if (!/^[0-9a-f]{64}$/.test(record.publicKey) || !/^[0-9a-f]{128}$/.test(signature)) return false
    const expectedId = `did:civic:${bytesToHex(sha256(new TextEncoder().encode(record.publicKey))).slice(0, 32)}`
    return record.ownerId === expectedId && ed25519.verifyAsync(
      hexToBytes(signature),
      new TextEncoder().encode(canonicalize(payload)),
      hexToBytes(record.publicKey)
    )
  }

  const publicKeyBytes = decodeBase64Url(record.publicKey)
  const expectedId = bytesToHex(sha256(publicKeyBytes))
  if (record.ownerId !== `node:${expectedId}`) return false
  const publicKey = await crypto.subtle.importKey(
    'spki',
    publicKeyBytes,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  )
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    decodeBase64Url(signature),
    new TextEncoder().encode(canonicalize(payload))
  )
}

async function verifyHeartbeat(value: unknown): Promise<VaultNodeHeartbeat | null> {
  if (!value || typeof value !== 'object') return null
  const heartbeat = value as Partial<VaultNodeHeartbeat>
  if (heartbeat.type !== 'vault_node_heartbeat_v1' || heartbeat.is247Node !== true ||
      typeof heartbeat.nodeId !== 'string' || typeof heartbeat.mediaCount !== 'number' ||
      !Number.isSafeInteger(heartbeat.mediaCount) || heartbeat.mediaCount < 0 ||
      typeof heartbeat.timestamp !== 'number' || Math.abs(Date.now() - heartbeat.timestamp) > HEARTBEAT_FRESHNESS_MS ||
      typeof heartbeat.publicKey !== 'string' || typeof heartbeat.signature !== 'string') return null

  try {
    const publicKeyBytes = decodeBase64Url(heartbeat.publicKey)
    if (heartbeat.nodeId !== `node:${bytesToHex(sha256(publicKeyBytes))}`) return null
    const publicKey = await crypto.subtle.importKey(
      'spki',
      publicKeyBytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    )
    const { signature, ...payload } = heartbeat
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      decodeBase64Url(signature),
      new TextEncoder().encode(canonicalize(payload))
    )
    return valid ? heartbeat as VaultNodeHeartbeat : null
  } catch {
    return null
  }
}

export async function connectVaultMediaMesh(
  civicId: string,
  username: string,
  onMedia: (record: VaultMediaAnnouncement, heartbeat: VaultNodeHeartbeat | null) => void,
  onError: (error: Error) => void
): Promise<VaultMediaMesh> {
  const password = sessionStorage.getItem('civicverse_session_pass') || localStorage.getItem('civicverse_saved_session')
  if (!password) throw new Error('Unlock your Civic identity before seeding Vault media.')
  const identity = await CivicIdentity.restore(password)
  if (!identity || identity.did !== civicId) throw new Error('The active CivicID could not be verified for Vault media seeding.')

  const { default: WebTorrent } = await import('webtorrent')
  const client = new WebTorrent()
  const room = joinRoom({ appId: APP_ID }, ROOM_ID)
  let closed = false
  const seeded = new Map<string, SeededMedia>()
  const seeding = new Set<string>()
  const remoteRecords = new Set<string>()
  const createState = (
    media: VaultMediaAnnouncement[] = [],
    heartbeat: VaultNodeHeartbeat | null = null
  ): VaultMediaMeshState => {
    const state: VaultMediaMeshState = { type: 'vault_media_mesh_state_v1', media, heartbeat }
    const encoder = new TextEncoder()
    while (state.media.length && encoder.encode(JSON.stringify(state)).byteLength > MAX_CATALOG_BYTES) {
      state.media.pop()
    }
    return state
  }
  const state = room.makeUserState(STATE_NAMESPACE, createState(), {
    maxBytes: 65536,
    validate: isVaultMediaMeshState
  })

  const seedLocalMedia = async () => {
    const records = await listVaultMedia()
    const currentIds = new Set(records.map(record => record.id))
    for (const [id, current] of seeded) {
      if (currentIds.has(id)) continue
      seeded.delete(id)
      current.torrent.destroy(error => {
        if (error) onError(error)
      })
    }

    await Promise.all(records.map(async record => {
      if (closed || seeded.has(record.id) || seeding.has(record.id)) return
      seeding.add(record.id)
      try {
        const file = await getVaultMediaFile(record.id)
        let torrent: SeededMedia['torrent'] & { on: (event: string, handler: (error: Error) => void) => void }
        torrent = client.seed(file, { announce: ANNOUNCE_TRACKERS }, () => {
          if (closed) return
          void createBrowserMediaAnnouncement(record, torrent.magnetURI).then(announcement => {
            seeding.delete(record.id)
            if (closed) return
            seeded.set(record.id, { record, torrent, announcement })
            const media = [...seeded.values()].map(item => item.announcement)
            return state.set(createState(media))
          }).catch(error => {
            seeding.delete(record.id)
            onError(asError(error, 'Could not announce Vault media.'))
          })
        }) as SeededMedia['torrent'] & { on: (event: string, handler: (error: Error) => void) => void }
        torrent.on('error', error => {
          seeding.delete(record.id)
          onError(error)
        })
      } catch (error) {
        seeding.delete(record.id)
        onError(asError(error, `Could not seed ${record.name}.`))
      }
    }))
    await state.set(createState([...seeded.values()].map(item => item.announcement)))
  }

  const createBrowserMediaAnnouncement = async (record: StoredVaultMedia, magnetURI: string) => {
    const unsigned = {
      type: 'vault_media_v1' as const,
      source: 'browser' as const,
      ownerId: identity.did,
      ownerName: username.slice(0, 48),
      name: record.name.slice(0, 240),
      mimeType: record.mimeType,
      size: record.size,
      magnetURI,
      timestamp: Date.now(),
      publicKey: identity.publicKey
    }
    return { ...unsigned, signature: await identity.signMessage(canonicalize(unsigned)) }
  }

  const unsubscribeChanges = state.onChange((value, context) => {
    if (context.self || context.removed || closed || !isVaultMediaMeshState(value)) return
    void verifyHeartbeat(value.heartbeat).then(async heartbeat => {
      for (const record of value.media) {
        if (!isValidAnnouncement(record)) continue
        if (record.source === 'node' &&
            (!heartbeat || record.ownerId !== heartbeat.nodeId || record.publicKey !== heartbeat.publicKey)) continue
        const recordKey = `${context.userId}:${record.ownerId}:${record.magnetURI}`
        if (remoteRecords.has(recordKey) || !await verifyAnnouncement(record)) continue
        remoteRecords.add(recordKey)
        onMedia(record, record.source === 'node' ? heartbeat : null)
      }
    }).catch(error => onError(asError(error, 'Could not verify a Vault media peer.')))
  })
  room.onError(error => onError(new Error(`Vault media mesh ${error.code}: ${error.message}`)))

  try {
    await room.ready
    await seedLocalMedia()
    const mediaChangeHandler = () => {
      void seedLocalMedia().catch(error => onError(asError(error, 'Could not refresh local Vault media seeds.')))
    }
    window.addEventListener('civicverse:vault-media-changed', mediaChangeHandler)
    const refreshTimer = window.setInterval(mediaChangeHandler, 60_000)
    return {
      close: async () => {
        if (closed) return
        closed = true
        window.removeEventListener('civicverse:vault-media-changed', mediaChangeHandler)
        window.clearInterval(refreshTimer)
        unsubscribeChanges()
        await room.leave()
        await new Promise<void>((resolve, reject) => {
          client.destroy(error => error ? reject(error) : resolve())
        })
      }
    }
  } catch (error) {
    closed = true
    unsubscribeChanges()
    await room.leave()
    await new Promise<void>((resolve, reject) => {
      client.destroy(destroyError => destroyError ? reject(destroyError) : resolve())
    })
    throw error
  }
}

function asError(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback)
}
