const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const express = require('express')

const router = express.Router()
const storePath = process.env.CIVICVERSE_SOCIAL_STORE || path.join(__dirname, '..', '..', 'data', 'social.json')
const mediaDirectory = path.join(path.dirname(storePath), 'social-media')
const streams = new Set()
const usedNonces = new Map()
const DID_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')
const MESSAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_MAILBOX_MESSAGES = 100
const mediaExtensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a'
}

function readStore() {
  if (!fs.existsSync(storePath)) return { profiles: {}, posts: [], relationships: [], groups: [], storefronts: {}, dmKeys: {}, mailboxes: {} }
  const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'))
  return {
    profiles: parsed.profiles || {},
    posts: Array.isArray(parsed.posts) ? parsed.posts : [],
    relationships: Array.isArray(parsed.relationships) ? parsed.relationships : [],
    groups: Array.isArray(parsed.groups) ? parsed.groups : [],
    storefronts: parsed.storefronts && typeof parsed.storefronts === 'object' ? parsed.storefronts : {},
    dmKeys: parsed.dmKeys && typeof parsed.dmKeys === 'object' ? parsed.dmKeys : {},
    mailboxes: parsed.mailboxes && typeof parsed.mailboxes === 'object' ? parsed.mailboxes : {}
  }
}

let store = readStore()

function saveStore() {
  fs.mkdirSync(path.dirname(storePath), { recursive: true })
  const temporaryPath = `${storePath}.tmp`
  fs.writeFileSync(temporaryPath, JSON.stringify(store), 'utf8')
  fs.renameSync(temporaryPath, storePath)
  if (!fs.existsSync(mediaDirectory)) return
  const retainedMedia = new Set(store.posts.map(post => {
    const match = post.media && /^\/api\/social\/media\/([0-9a-f-]{36})$/i.exec(post.media.url)
    return match && mediaExtensions[post.media.mimeType] ? `${match[1]}.${mediaExtensions[post.media.mimeType]}` : ''
  }).filter(Boolean))
  for (const filename of fs.readdirSync(mediaDirectory)) {
    if (/^[0-9a-f-]{36}\.(png|jpg|gif|webp|mp4|mp3|ogg|wav|m4a)$/i.test(filename) && !retainedMedia.has(filename)) {
      fs.unlinkSync(path.join(mediaDirectory, filename))
    }
  }
}

function canonicalize(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function verifySignedAction(req, res, next) {
  try {
    const { payload, publicKey, signature } = req.body || {}
    if (!payload || !publicKey || !signature || typeof payload.actorId !== 'string') {
      return res.status(400).json({ error: 'signed_action_required' })
    }

    const publicKeyBytes = Buffer.from(publicKey, 'hex')
    const signatureBytes = Buffer.from(signature, 'hex')
    if (publicKeyBytes.length !== 32 || signatureBytes.length !== 64) {
      return res.status(400).json({ error: 'invalid_signature_format' })
    }

    const didHash = crypto.createHash('sha256').update(publicKey, 'utf8').digest('hex').slice(0, 32)
    if (payload.actorId !== `did:civic:${didHash}`) {
      return res.status(403).json({ error: 'identity_key_mismatch' })
    }

    const timestamp = Number(payload.timestamp)
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
      return res.status(400).json({ error: 'action_expired' })
    }

    const key = crypto.createPublicKey({
      key: Buffer.concat([DID_PREFIX, publicKeyBytes]),
      format: 'der',
      type: 'spki'
    })
    if (!crypto.verify(null, Buffer.from(canonicalize(payload)), key, signatureBytes)) {
      return res.status(403).json({ error: 'invalid_signature' })
    }
    if (typeof payload.nonce !== 'string' || payload.nonce.length > 128 || usedNonces.has(payload.nonce)) {
      return res.status(409).json({ error: 'action_replayed' })
    }
    for (const [nonce, createdAt] of usedNonces) {
      if (Date.now() - createdAt > 5 * 60 * 1000) usedNonces.delete(nonce)
    }
    usedNonces.set(payload.nonce, Date.now())

    req.socialAction = payload
    req.socialIdentityPublicKey = publicKey
    req.socialSignature = signature
    next()
  } catch (error) {
    next(error)
  }
}

function publishUpdate() {
  const update = `event: feed_update\ndata: ${Date.now()}\n\n`
  for (const response of streams) {
    if (response.destroyed || response.writableEnded) {
      streams.delete(response)
      continue
    }
    response.write(update)
  }
}

function publicProfile(profile) {
  return profile ? { effect: 'none', ...profile } : null
}

function isCivicId(value) {
  return typeof value === 'string' && /^did:civic:[0-9a-f]{32}$/.test(value)
}

function areAcceptedFriends(leftId, rightId) {
  return store.relationships.some(row => row.type === 'friend' && row.status === 'accepted' &&
    ((row.actorId === leftId && row.targetId === rightId) || (row.actorId === rightId && row.targetId === leftId)))
}

function isP256PublicKey(value) {
  if (!value || typeof value !== 'object' || value.kty !== 'EC' || value.crv !== 'P-256' ||
      typeof value.x !== 'string' || typeof value.y !== 'string' || 'd' in value) return false
  try {
    const key = crypto.createPublicKey({ key: value, format: 'jwk' })
    return key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails.namedCurve === 'prime256v1'
  } catch {
    return false
  }
}

function decodeBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) return null
  const decoded = Buffer.from(value, 'base64url')
  return decoded.toString('base64url') === value ? decoded : null
}

function pruneMailboxes(now = Date.now()) {
  let changed = false
  for (const [recipientId, messages] of Object.entries(store.mailboxes)) {
    const retained = Array.isArray(messages)
      ? messages.filter(message => Number.isFinite(message.expiresAt) && message.expiresAt > now)
      : []
    if (!Array.isArray(messages) || retained.length !== messages.length) {
      changed = true
      if (retained.length) store.mailboxes[recipientId] = retained
      else delete store.mailboxes[recipientId]
    }
  }
  return changed
}

router.get('/media/:mediaId', (req, res, next) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.mediaId)) return res.status(400).json({ error: 'invalid_media_id' })
  const media = store.posts.map(post => post.media).find(item => item && item.url === `/api/social/media/${req.params.mediaId}`)
  if (!media || !mediaExtensions[media.mimeType]) return res.status(404).json({ error: 'media_not_found' })
  const mediaPath = path.join(mediaDirectory, `${req.params.mediaId}.${mediaExtensions[media.mimeType]}`)
  res.type(media.mimeType)
  res.set('Cache-Control', 'public, max-age=31536000, immutable')
  res.sendFile(mediaPath, error => {
    if (error && !res.headersSent) {
      if (error.code === 'ENOENT') return res.status(404).json({ error: 'media_not_found' })
      next(error)
    }
  })
})

router.get('/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  })
  res.flushHeaders()
  res.write('event: ready\ndata: connected\n\n')
  streams.add(res)
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 25000)
  req.on('close', () => {
    clearInterval(heartbeat)
    streams.delete(res)
  })
})

router.get('/search', (req, res) => {
  const query = String(req.query.q || '').trim().toLowerCase()
  if (query.length < 2) return res.json([])
  const results = Object.values(store.profiles)
    .filter(profile => profile.username.toLowerCase().includes(query) || profile.civicId.toLowerCase().includes(query))
    .slice(0, 20)
    .map(publicProfile)
  res.json(results)
})

router.get('/profiles/:civicId', (req, res) => {
  const profile = store.profiles[req.params.civicId]
  if (!profile) return res.status(404).json({ error: 'profile_not_found' })
  const relationships = store.relationships
  const posts = store.posts.filter(post => post.authorId === profile.civicId).slice(-50).reverse()
  res.json({
    profile: publicProfile(profile),
    posts,
    followerCount: relationships.filter(row => row.type === 'follow' && row.targetId === profile.civicId).length,
    followingCount: relationships.filter(row => row.type === 'follow' && row.actorId === profile.civicId).length
  })
})

router.get('/storefront/:civicId', (req, res) => {
  res.json(store.storefronts[req.params.civicId] || null)
})

router.put('/storefront/:civicId', verifySignedAction, (req, res) => {
  const action = req.socialAction
  if (action.actorId !== req.params.civicId || action.type !== 'storefront') {
    return res.status(403).json({ error: 'profile_owner_required' })
  }
  const { banner, style } = action
  if (typeof banner !== 'string' || banner.trim().length < 1 || banner.length > 90 ||
      !['neon', 'marquee', 'scanline', 'rainbow', 'glitch'].includes(style)) {
    return res.status(400).json({ error: 'invalid_storefront_sign' })
  }
  const storefront = { civicId: action.actorId, banner: banner.trim(), style, updatedAt: Date.now() }
  store.storefronts[action.actorId] = storefront
  saveStore()
  publishUpdate()
  res.json(storefront)
})

router.put('/profiles/:civicId', verifySignedAction, (req, res) => {
  const action = req.socialAction
  if (action.actorId !== req.params.civicId || action.type !== 'profile') {
    return res.status(403).json({ error: 'profile_owner_required' })
  }
  const { username, about, status, theme, cursor, character } = action.profile || {}
  const backgroundColor = action.profile?.backgroundColor ?? '#080b18'
  const effect = action.profile?.effect || 'none'
  if (typeof username !== 'string' || username.trim().length < 1 || username.trim().length > 32) {
    return res.status(400).json({ error: 'invalid_username' })
  }
  if (typeof about !== 'string' || about.length > 500 || typeof status !== 'string' || status.length > 160) {
    return res.status(400).json({ error: 'invalid_profile_text' })
  }
  if (!['nebula', 'aurora', 'sunset', 'ocean', 'synthwave', 'forest'].includes(theme) ||
      !['sparkle', 'comet', 'crosshair', 'none'].includes(cursor) ||
      !['none', 'stars', 'aurora', 'glow'].includes(effect) ||
      typeof backgroundColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(backgroundColor)) {
    return res.status(400).json({ error: 'invalid_profile_style' })
  }
  const previousStatus = store.profiles[action.actorId]?.status || ''
  const nextStatus = status.trim()
  const updatedAt = Date.now()
  store.profiles[action.actorId] = {
    civicId: action.actorId,
    username: username.trim(),
    about: about.trim(),
    status: nextStatus,
    theme,
    cursor,
    effect,
    backgroundColor,
    character: character && typeof character === 'object' ? character : null,
    updatedAt
  }
  if (previousStatus !== nextStatus && nextStatus) {
    store.posts.push({
      id: crypto.randomUUID(),
      kind: 'status',
      authorId: action.actorId,
      authorName: username.trim(),
      content: nextStatus,
      media: null,
      createdAt: updatedAt,
      reactions: {}
    })
    store.posts = store.posts.slice(-1000)
  }
  saveStore()
  publishUpdate()
  res.json(publicProfile(store.profiles[action.actorId]))
})

router.get('/relationships', (req, res) => {
  const viewerId = String(req.query.viewerId || '')
  res.json(store.relationships.filter(row => row.actorId === viewerId || row.targetId === viewerId))
})

router.get('/groups', (req, res) => {
  res.json(store.groups.slice(-50).reverse())
})

router.get('/feed', (req, res) => {
  const viewerId = String(req.query.viewerId || '')
  const networkIds = new Set([viewerId])
  store.relationships.forEach(row => {
    if (row.type === 'follow' && row.actorId === viewerId) networkIds.add(row.targetId)
    if (row.type === 'friend' && row.status === 'accepted' && (row.actorId === viewerId || row.targetId === viewerId)) {
      networkIds.add(row.actorId === viewerId ? row.targetId : row.actorId)
    }
  })

  res.json({
    posts: store.posts.filter(post => networkIds.has(post.authorId)).slice(-100).reverse(),
    groups: store.groups.filter(group => group.memberIds.includes(viewerId))
  })
})

router.get('/explore', (req, res) => {
  const requestedLimit = Number.parseInt(String(req.query.limit || '30'), 10)
  const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 30
  const posts = store.posts.slice(-limit).reverse().map(post => ({
    id: post.id,
    authorId: post.authorId,
    authorName: store.profiles[post.authorId]?.username || post.authorName || post.authorId,
    content: typeof post.content === 'string' ? post.content.slice(0, 500) : '',
    createdAt: post.createdAt,
    media: post.media && typeof post.media.url === 'string' ? {
      url: post.media.url,
      mimeType: post.media.mimeType,
      name: post.media.name
    } : undefined
  }))
  res.json({ posts })
})

router.get('/gallery', (_req, res) => {
  const artworks = store.posts
    .filter(post => post.media && typeof post.media.url === 'string' && /^image\//.test(post.media.mimeType))
    .slice()
    .reverse()
    .map(post => ({
      id: post.id,
      authorId: post.authorId,
      authorName: store.profiles[post.authorId]?.username || post.authorName || post.authorId,
      title: post.media.name,
      description: typeof post.content === 'string' ? post.content : '',
      imageUrl: post.media.url,
      mimeType: post.media.mimeType,
      createdAt: post.createdAt
    }))
  res.json({ artworks })
})

router.post('/relationships', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const targetId = typeof action.targetId === 'string' ? action.targetId.trim() : ''
  if (!targetId || targetId.length > 128 || targetId === action.actorId) {
    return res.status(400).json({ error: 'invalid_relationship_target' })
  }
  if (!['follow', 'friend'].includes(action.relationshipType) ||
      !['request', 'accept', 'remove'].includes(action.operation)) {
    return res.status(400).json({ error: 'invalid_relationship_action' })
  }

  const existing = store.relationships.find(row =>
    row.type === action.relationshipType && row.actorId === action.actorId && row.targetId === targetId
  )

  if (action.relationshipType === 'follow') {
    if (action.operation === 'remove') store.relationships = store.relationships.filter(row => row !== existing)
    else if (!existing) store.relationships.push({ type: 'follow', actorId: action.actorId, targetId, status: 'accepted' })
  } else if (action.operation === 'request') {
    if (!existing) store.relationships.push({ type: 'friend', actorId: action.actorId, targetId, status: 'pending' })
  } else if (action.operation === 'accept') {
    const request = store.relationships.find(row =>
      row.type === 'friend' && row.actorId === targetId && row.targetId === action.actorId && row.status === 'pending'
    )
    if (!request) return res.status(404).json({ error: 'friend_request_not_found' })
    request.status = 'accepted'
  } else {
    store.relationships = store.relationships.filter(row =>
      !(row.type === 'friend' && ((row.actorId === action.actorId && row.targetId === targetId) ||
        (row.actorId === targetId && row.targetId === action.actorId)))
    )
  }
  saveStore()
  publishUpdate()
  res.json({ saved: true })
})

router.post('/messages/key', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const peerId = action.peerId
  if (action.type !== 'direct_message_key' || !isCivicId(peerId) || peerId === action.actorId) {
    return res.status(400).json({ error: 'invalid_direct_message_key' })
  }
  if (!areAcceptedFriends(action.actorId, peerId)) {
    return res.status(403).json({ error: 'friendship_required' })
  }
  if (!isP256PublicKey(action.publicKey)) {
    return res.status(400).json({ error: 'invalid_direct_message_public_key' })
  }

  store.dmKeys[`${action.actorId}:${peerId}`] = {
    actorId: action.actorId,
    peerId,
    publicKey: action.publicKey,
    identityPublicKey: req.socialIdentityPublicKey,
    signature: req.socialSignature,
    signedPayload: action,
    updatedAt: Date.now()
  }
  saveStore()
  res.json({ published: true })
})

router.post('/messages/key/poll', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const peerId = action.peerId
  if (action.type !== 'direct_message_key_poll' || !isCivicId(peerId) || peerId === action.actorId) {
    return res.status(400).json({ error: 'invalid_direct_message_key_request' })
  }
  if (!areAcceptedFriends(action.actorId, peerId)) {
    return res.status(403).json({ error: 'friendship_required' })
  }
  const published = store.dmKeys[`${peerId}:${action.actorId}`]
  if (!published) return res.status(404).json({ error: 'direct_message_key_not_found' })
  res.json({
    publicKey: published.publicKey,
    identityPublicKey: published.identityPublicKey,
    signature: published.signature,
    signedPayload: published.signedPayload
  })
})

router.post('/messages/send', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const recipientId = action.recipientId
  const envelope = action.envelope
  if (action.type !== 'direct_message' || !isCivicId(recipientId) || recipientId === action.actorId ||
      typeof action.messageId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(action.messageId)) {
    return res.status(400).json({ error: 'invalid_direct_message' })
  }
  if (!areAcceptedFriends(action.actorId, recipientId)) {
    return res.status(403).json({ error: 'friendship_required' })
  }
  const ciphertext = envelope && decodeBase64Url(envelope.ciphertext)
  const iv = envelope && decodeBase64Url(envelope.iv)
  if (!ciphertext || ciphertext.length < 16 || ciphertext.length > 16 * 1024 ||
      !iv || iv.length !== 12 || !isP256PublicKey(envelope.senderPublicKey)) {
    return res.status(400).json({ error: 'invalid_direct_message_envelope' })
  }
  const senderKey = store.dmKeys[`${action.actorId}:${recipientId}`]
  if (!senderKey || canonicalize(senderKey.publicKey) !== canonicalize(envelope.senderPublicKey)) {
    return res.status(409).json({ error: 'sender_direct_message_key_not_published' })
  }

  const now = Date.now()
  const mailboxesChanged = pruneMailboxes(now)
  const mailbox = store.mailboxes[recipientId] || []
  if (mailbox.some(message => message.id === action.messageId)) {
    if (mailboxesChanged) saveStore()
    return res.json({ queued: true, messageId: action.messageId, expiresAt: mailbox.find(message => message.id === action.messageId).expiresAt })
  }
  if (mailbox.length >= MAX_MAILBOX_MESSAGES) {
    if (mailboxesChanged) saveStore()
    return res.status(429).json({ error: 'direct_message_mailbox_full' })
  }
  const message = {
    id: action.messageId,
    senderId: action.actorId,
    senderName: typeof action.actorUsername === 'string' ? action.actorUsername.slice(0, 48) : 'Citizen',
    createdAt: now,
    expiresAt: now + MESSAGE_TTL_MS,
    envelope
  }
  mailbox.push(message)
  store.mailboxes[recipientId] = mailbox
  saveStore()
  res.status(202).json({ queued: true, messageId: message.id, expiresAt: message.expiresAt })
})

router.post('/messages/poll', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const senderId = action.senderId
  if (action.type !== 'direct_message_poll' || !isCivicId(senderId) || senderId === action.actorId) {
    return res.status(400).json({ error: 'invalid_direct_message_poll' })
  }
  if (!areAcceptedFriends(action.actorId, senderId)) {
    return res.status(403).json({ error: 'friendship_required' })
  }
  const mailboxesChanged = pruneMailboxes()
  const mailbox = store.mailboxes[action.actorId] || []
  const messages = mailbox.filter(message => message.senderId === senderId).slice(0, 50)
  if (mailboxesChanged) saveStore()
  res.json({ messages })
})

router.post('/messages/ack', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const senderId = action.senderId
  const messageIds = action.messageIds
  if (action.type !== 'direct_message_ack' || !isCivicId(senderId) || senderId === action.actorId ||
      !Array.isArray(messageIds) || !messageIds.length || messageIds.length > 50 ||
      messageIds.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    return res.status(400).json({ error: 'invalid_direct_message_ack' })
  }
  if (!areAcceptedFriends(action.actorId, senderId)) {
    return res.status(403).json({ error: 'friendship_required' })
  }
  const acknowledgedIds = new Set(messageIds)
  const mailbox = store.mailboxes[action.actorId] || []
  const retained = mailbox.filter(message => message.senderId !== senderId || !acknowledgedIds.has(message.id))
  if (retained.length !== mailbox.length) {
    if (retained.length) store.mailboxes[action.actorId] = retained
    else delete store.mailboxes[action.actorId]
    saveStore()
  }
  res.json({ acknowledged: mailbox.length - retained.length })
})

router.post('/posts', verifySignedAction, (req, res) => {
  const action = req.socialAction
  if (action.type !== 'post' || typeof action.content !== 'string' || action.content.trim().length > 2000) {
    return res.status(400).json({ error: 'invalid_post' })
  }
  let media = null
  let mediaPath = null
  if (action.media) {
    const source = action.media.dataUrl
    const match = typeof source === 'string' && /^data:([^;,]+);base64,([a-z0-9+/]+={0,2})$/i.exec(source)
    if (!match || !mediaExtensions[match[1]] || typeof action.media.name !== 'string') {
      return res.status(400).json({ error: 'invalid_media' })
    }
    const bytes = Buffer.from(match[2], 'base64')
    if (!bytes.length || bytes.length > 6 * 1024 * 1024 || bytes.toString('base64') !== match[2]) {
      return res.status(400).json({ error: 'invalid_media_size_or_encoding' })
    }
    fs.mkdirSync(mediaDirectory, { recursive: true })
    const usedBytes = fs.readdirSync(mediaDirectory).reduce((total, filename) =>
      total + fs.statSync(path.join(mediaDirectory, filename)).size, 0)
    if (usedBytes + bytes.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'media_storage_limit_reached' })
    const mediaId = crypto.randomUUID()
    mediaPath = path.join(mediaDirectory, `${mediaId}.${mediaExtensions[match[1]]}`)
    fs.writeFileSync(mediaPath, bytes, { flag: 'wx' })
    media = {
      name: path.basename(action.media.name).slice(0, 120),
      mimeType: match[1],
      url: `/api/social/media/${mediaId}`
    }
  }
  if (!action.content.trim() && !media) return res.status(400).json({ error: 'empty_post' })
  const post = {
    id: crypto.randomUUID(),
    authorId: action.actorId,
    authorName: store.profiles[action.actorId]?.username || action.actorId,
    content: action.content.trim(),
    media,
    createdAt: Date.now(),
    reactions: {}
  }
  store.posts.push(post)
  store.posts = store.posts.slice(-1000)
  try {
    saveStore()
  } catch (error) {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath)
    throw error
  }
  publishUpdate()
  res.status(201).json(post)
})

router.post('/reactions', verifySignedAction, (req, res) => {
  const action = req.socialAction
  const post = store.posts.find(item => item.id === action.postId)
  if (action.type !== 'reaction' || !post || !['like', 'dislike', 'remove'].includes(action.reaction)) {
    return res.status(400).json({ error: 'invalid_reaction' })
  }
  if (action.reaction === 'remove') delete post.reactions[action.actorId]
  else post.reactions[action.actorId] = action.reaction
  saveStore()
  publishUpdate()
  res.json(post)
})

router.post('/groups', verifySignedAction, (req, res) => {
  const action = req.socialAction
  if (action.type !== 'group' || !['create', 'join', 'leave'].includes(action.operation)) {
    return res.status(400).json({ error: 'invalid_group_action' })
  }
  let group
  if (action.operation === 'create') {
    const name = typeof action.name === 'string' ? action.name.trim() : ''
    if (name.length < 2 || name.length > 48 || typeof action.description !== 'string' || action.description.length > 280) {
      return res.status(400).json({ error: 'invalid_group_details' })
    }
    group = { id: crypto.randomUUID(), name, description: action.description.trim(), ownerId: action.actorId, memberIds: [action.actorId], createdAt: Date.now() }
    store.groups.push(group)
  } else {
    group = store.groups.find(item => item.id === action.groupId)
    if (!group) return res.status(404).json({ error: 'group_not_found' })
    if (action.operation === 'join' && !group.memberIds.includes(action.actorId)) group.memberIds.push(action.actorId)
    if (action.operation === 'leave') group.memberIds = group.memberIds.filter(id => id !== action.actorId)
  }
  saveStore()
  publishUpdate()
  res.json(group)
})

module.exports = router
