const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')

const DATA_ROOT = process.env.CIVICVERSE_DATA_DIR || path.resolve(__dirname, '..', '..', 'data')
const VAULT_DIR = process.env.CIVICVERSE_VAULT_DIR || path.join(DATA_ROOT, 'vault')
const IDENTITY_FILE = process.env.CIVICVERSE_NODE_IDENTITY_FILE || path.join(DATA_ROOT, 'identity', 'keys.json')
const MEDIA_ROOM = 'global-vault-media-v1'
const MEDIA_STATE = 'vault-media-catalog-v1'
const APP_ID = 'civicverse.github.io/civic-social'
const MAX_CATALOG_BYTES = 60 * 1024
const MEDIA_LIMIT = Math.min(128, Math.max(1, Number.parseInt(process.env.CIVICVERSE_MAX_SEED_FILES || '64', 10) || 64))
const SCAN_INTERVAL_MS = Math.max(5_000, Number.parseInt(process.env.CIVICVERSE_VAULT_SCAN_MS || '15000', 10) || 15000)
const HEARTBEAT_INTERVAL_MS = 30_000
const TORRENT_PORT = Number.parseInt(process.env.CIVICVERSE_WEBTORRENT_PORT || '6881', 10) || 6881
const TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev'
]

const MIME_TYPES = new Map([
  ['.aac', 'audio/aac'],
  ['.flac', 'audio/flac'],
  ['.m4a', 'audio/mp4'],
  ['.mp3', 'audio/mpeg'],
  ['.oga', 'audio/ogg'],
  ['.ogg', 'audio/ogg'],
  ['.opus', 'audio/opus'],
  ['.wav', 'audio/wav'],
  ['.weba', 'audio/webm'],
  ['.webm', 'video/webm'],
  ['.mkv', 'video/x-matroska'],
  ['.mov', 'video/quicktime'],
  ['.mp4', 'video/mp4'],
  ['.ogv', 'video/ogg']
])

function canonicalize(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString('base64url')
}

function signPayload(payload, identity) {
  return crypto.sign(
    'sha256',
    Buffer.from(canonicalize(payload)),
    { key: identity.privateKey, dsaEncoding: 'ieee-p1363' }
  ).toString('base64url')
}

async function loadNodeIdentity() {
  await fs.mkdir(path.dirname(IDENTITY_FILE), { recursive: true, mode: 0o700 })
  let stored
  try {
    stored = JSON.parse(await fs.readFile(IDENTITY_FILE, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  if (!stored) {
    const pair = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    })
    stored = {
      version: 1,
      algorithm: 'ECDSA-P256-SHA256',
      publicKey: encodeBase64Url(crypto.createPublicKey(pair.publicKey).export({ type: 'spki', format: 'der' })),
      privateKey: pair.privateKey,
      createdAt: Date.now()
    }
    const temporaryFile = `${IDENTITY_FILE}.${process.pid}.tmp`
    await fs.writeFile(temporaryFile, JSON.stringify(stored), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    await fs.rename(temporaryFile, IDENTITY_FILE)
  }

  if (stored.version !== 1 || stored.algorithm !== 'ECDSA-P256-SHA256' ||
      typeof stored.privateKey !== 'string' || typeof stored.publicKey !== 'string') {
    throw new Error('Vault node identity file has an unsupported or invalid format.')
  }

  const privateKey = crypto.createPrivateKey(stored.privateKey)
  const publicKeyBytes = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  if (encodeBase64Url(publicKeyBytes) !== stored.publicKey) {
    throw new Error('Vault node identity public and private keys do not match.')
  }

  await fs.chmod(IDENTITY_FILE, 0o600)
  const identity = {
    privateKey,
    publicKey: stored.publicKey,
    nodeId: `node:${crypto.createHash('sha256').update(publicKeyBytes).digest('hex')}`
  }
  const challenge = crypto.randomBytes(32)
  const signature = crypto.sign('sha256', challenge, { key: identity.privateKey, dsaEncoding: 'ieee-p1363' })
  const valid = crypto.verify(
    'sha256',
    challenge,
    { key: crypto.createPublicKey(identity.privateKey), dsaEncoding: 'ieee-p1363' },
    signature
  )
  if (!valid) throw new Error('Vault node identity could not sign a verification challenge.')
  return identity
}

async function walkMedia(directory, files = []) {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await walkMedia(filePath, files)
      continue
    }
    if (!entry.isFile() || !MIME_TYPES.has(path.extname(entry.name).toLowerCase())) continue
    const stat = await fs.stat(filePath)
    if (stat.size > 0) files.push({ filePath, name: entry.name, size: stat.size, mtimeMs: stat.mtimeMs })
  }
  return files
}

function createHeartbeat(identity, mediaCount) {
  const payload = {
    type: 'vault_node_heartbeat_v1',
    nodeId: identity.nodeId,
    is247Node: true,
    mediaCount,
    timestamp: Date.now(),
    publicKey: identity.publicKey
  }
  return { ...payload, signature: signPayload(payload, identity) }
}

function createMediaRecord(file, torrent, identity) {
  const payload = {
    type: 'vault_media_v1',
    source: 'node',
    ownerId: identity.nodeId,
    ownerName: 'Civicverse 24/7 Vault Node',
    name: file.name.slice(0, 240),
    mimeType: MIME_TYPES.get(path.extname(file.name).toLowerCase()),
    size: file.size,
    magnetURI: torrent.magnetURI,
    timestamp: Date.now(),
    publicKey: identity.publicKey
  }
  return { ...payload, signature: signPayload(payload, identity) }
}

async function main() {
  const [{ default: WebTorrent }, { joinRoom }, { RTCPeerConnection }] = await Promise.all([
    import('webtorrent'),
    import('trystero'),
    import('werift')
  ])
  const identity = await loadNodeIdentity()
  await fs.mkdir(VAULT_DIR, { recursive: true, mode: 0o700 })

  const client = new WebTorrent({ torrentPort: TORRENT_PORT, dhtPort: TORRENT_PORT })
  const seeded = new Map()
  let room
  let mediaState
  let closing = false
  let publishPromise = Promise.resolve()
  let retryMeshTimer
  let scanTimer
  let heartbeatTimer

  client.on('error', error => console.error('[VaultNode] WebTorrent client error:', error))

  const publishState = () => {
    publishPromise = publishPromise.then(async () => {
      if (closing || !mediaState) return
      const entries = [...seeded.values()].filter(entry => entry.torrent && entry.file).slice(0, MEDIA_LIMIT)
      const media = entries.map(entry => createMediaRecord(entry.file, entry.torrent, identity))
      const state = {
        type: 'vault_media_mesh_state_v1',
        media,
        heartbeat: createHeartbeat(identity, seeded.size)
      }
      while (media.length && Buffer.byteLength(JSON.stringify(state), 'utf8') > MAX_CATALOG_BYTES) {
        media.pop()
      }
      await mediaState.set(state)
    }).catch(error => {
      console.error('[VaultNode] Could not publish signed mesh state:', error)
    })
    return publishPromise
  }

  const connectMesh = async () => {
    if (closing || room) return
    let candidateRoom
    try {
      candidateRoom = joinRoom({
        appId: APP_ID,
        rtcPolyfill: RTCPeerConnection
      }, MEDIA_ROOM)
      candidateRoom.onError(error => {
        console.error(`[VaultNode] Trystero ${error.code}: ${error.message}`)
      })
      const candidateState = candidateRoom.makeUserState(MEDIA_STATE, {
        type: 'vault_media_mesh_state_v1',
        media: [],
        heartbeat: createHeartbeat(identity, 0)
      }, {
        maxBytes: 65536,
        validate: value => value?.type === 'vault_media_mesh_state_v1' &&
          Array.isArray(value.media) && value.media.length <= MEDIA_LIMIT
      })
      await Promise.race([
        candidateRoom.ready,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Trystero connection timed out.')), 30000))
      ])
      if (closing) {
        await candidateRoom.leave()
        return
      }
      room = candidateRoom
      mediaState = candidateState
      await publishState()
      console.log(`[VaultNode] Connected to P2P media room as ${identity.nodeId}.`)
    } catch (error) {
      if (candidateRoom) {
        try {
          await candidateRoom.leave()
        } catch (leaveError) {
          console.warn('[VaultNode] Could not close an incomplete mesh connection:', leaveError)
        }
      }
      console.warn('[VaultNode] P2P media room unavailable; will retry:', error)
      if (!closing) retryMeshTimer = setTimeout(connectMesh, 30_000)
    }
  }

  const scanVault = async () => {
    if (closing) return
    try {
      const files = (await walkMedia(VAULT_DIR)).slice(0, MEDIA_LIMIT)
      const currentPaths = new Set(files.map(file => file.filePath))
      for (const [filePath, entry] of seeded) {
        if (currentPaths.has(filePath) && entry.fingerprint === `${entry.file.size}:${entry.file.mtimeMs}`) continue
        seeded.delete(filePath)
        if (entry.torrent) await new Promise(resolve => entry.torrent.destroy(() => resolve()))
      }

      for (const file of files) {
        if (closing || seeded.has(file.filePath)) continue
        const fingerprint = `${file.size}:${file.mtimeMs}`
        const entry = { file, fingerprint, torrent: null }
        seeded.set(file.filePath, entry)
        try {
          entry.torrent = client.seed(file.filePath, { announce: TRACKERS }, torrent => {
            entry.torrent = torrent
            console.log(`[VaultNode] Seeding ${file.name} (${torrent.infoHash}).`)
            void publishState()
          })
          entry.torrent.on('error', error => {
            console.error(`[VaultNode] Could not seed ${file.name}:`, error)
            seeded.delete(file.filePath)
          })
        } catch (error) {
          seeded.delete(file.filePath)
          console.error(`[VaultNode] Could not start seeding ${file.name}:`, error)
        }
      }
      await publishState()
    } catch (error) {
      console.error('[VaultNode] Could not scan the media vault:', error)
    }
  }

  const shutdown = async () => {
    if (closing) return
    closing = true
    clearInterval(scanTimer)
    clearInterval(heartbeatTimer)
    clearTimeout(retryMeshTimer)
    if (room) await room.leave()
    await new Promise((resolve, reject) => {
      client.destroy(error => error ? reject(error) : resolve())
    })
  }

  process.once('SIGINT', () => void shutdown().catch(error => {
    console.error('[VaultNode] Shutdown failed:', error)
    process.exitCode = 1
  }))
  process.once('SIGTERM', () => void shutdown().catch(error => {
    console.error('[VaultNode] Shutdown failed:', error)
    process.exitCode = 1
  }))

  console.log(`[VaultNode] Persistent media directory: ${VAULT_DIR}`)
  console.log(`[VaultNode] Node identity: ${identity.nodeId}`)
  await scanVault()
  scanTimer = setInterval(() => void scanVault(), SCAN_INTERVAL_MS)
  heartbeatTimer = setInterval(() => void publishState(), HEARTBEAT_INTERVAL_MS)
  void connectMesh()
}

main().catch(error => {
  console.error('[VaultNode] Startup failed:', error)
  process.exitCode = 1
})
