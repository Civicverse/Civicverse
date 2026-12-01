const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const express = require('express')
const { after, before, test } = require('node:test')

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'civicverse-social-'))
process.env.CIVICVERSE_SOCIAL_STORE = path.join(testDirectory, 'social.json')
const socialRouter = require('../services/social-service')
const app = express()
app.use(express.json({ limit: '10mb' }))
app.use('/api/social', socialRouter)

let server
let baseUrl

function canonicalize(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function makeIdentity() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
  const publicKeyHex = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex')
  const civicId = `did:civic:${crypto.createHash('sha256').update(publicKeyHex, 'utf8').digest('hex').slice(0, 32)}`
  return { privateKey, publicKeyHex, civicId }
}

function makeP256PublicKey() {
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  return publicKey.export({ format: 'jwk' })
}

function sign(identity, value) {
  const payload = { ...value, actorId: identity.civicId, timestamp: Date.now(), nonce: crypto.randomUUID() }
  return {
    payload,
    publicKey: identity.publicKeyHex,
    signature: crypto.sign(null, Buffer.from(canonicalize(payload)), identity.privateKey).toString('hex')
  }
}

async function request(route, method = 'GET', body) {
  return fetch(`${baseUrl}/api/social${route}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  })
}

before(async () => {
  server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  fs.rmSync(testDirectory, { recursive: true, force: true })
})

test('signed profiles, feed, media, reactions, groups, and replay checks work end to end', async () => {
  const alice = makeIdentity()
  const bob = makeIdentity()
  const profile = name => ({
    username: name, about: 'Hello, Civicverse.', status: '', theme: 'nebula', cursor: 'sparkle', effect: 'none', backgroundColor: '#21304a', character: null
  })

  const aliceProfileAction = sign(alice, { type: 'profile', profile: profile('Alice') })
  const aliceProfileResponse = await request(`/profiles/${encodeURIComponent(alice.civicId)}`, 'PUT', aliceProfileAction)
  assert.equal(aliceProfileResponse.status, 200)
  const aliceProfile = await aliceProfileResponse.json()
  assert.equal(aliceProfile.username, 'Alice')
  assert.equal(aliceProfile.backgroundColor, '#21304a')
  const invalidStyleResponse = await request(
    `/profiles/${encodeURIComponent(alice.civicId)}`,
    'PUT',
    sign(alice, { type: 'profile', profile: { ...profile('Alice'), backgroundColor: 'not-a-color' } })
  )
  assert.equal(invalidStyleResponse.status, 400)

  const bobProfileResponse = await request(`/profiles/${encodeURIComponent(bob.civicId)}`, 'PUT', sign(bob, { type: 'profile', profile: profile('Bob') }))
  assert.equal(bobProfileResponse.status, 200)
  const searchResponse = await request('/search?q=ali')
  assert.equal((await searchResponse.json())[0].civicId, alice.civicId)
  assert.deepEqual(await (await request(`/relationships?viewerId=${encodeURIComponent(bob.civicId)}`)).json(), [])
  assert.deepEqual(await (await request('/groups')).json(), [])

  const postResponse = await request('/posts', 'POST', sign(alice, {
    type: 'post',
    content: 'Hello from the plaza',
    media: {
      name: 'pixel.png',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/rZ8AAAAASUVORK5CYII='
    }
  }))
  assert.equal(postResponse.status, 201)
  const post = await postResponse.json()
  assert.equal(post.authorName, 'Alice')
  assert.equal(post.media.mimeType, 'image/png')
  const mediaResponse = await request(post.media.url.replace('/api/social', ''))
  assert.equal(mediaResponse.status, 200)
  assert.match(mediaResponse.headers.get('content-type'), /image\/png/)

  const emptyFeed = await (await request(`/feed?viewerId=${encodeURIComponent(bob.civicId)}`)).json()
  assert.equal(emptyFeed.posts.length, 0)

  const exploreFeed = await (await request('/explore?limit=1')).json()
  assert.equal(exploreFeed.posts.length, 1)
  assert.equal(exploreFeed.posts[0].id, post.id)
  assert.equal(exploreFeed.posts[0].authorName, 'Alice')
  assert.equal('reactions' in exploreFeed.posts[0], false)

  const galleryFeed = await (await request('/gallery')).json()
  assert.equal(galleryFeed.artworks.length, 1)
  assert.equal(galleryFeed.artworks[0].id, post.id)
  assert.equal(galleryFeed.artworks[0].title, 'pixel.png')
  assert.equal(galleryFeed.artworks[0].authorName, 'Alice')
  assert.equal(galleryFeed.artworks[0].imageUrl, post.media.url)

  const followResponse = await request('/relationships', 'POST', sign(bob, {
    relationshipType: 'follow', operation: 'request', targetId: alice.civicId
  }))
  assert.equal(followResponse.status, 200)
  const bobFeed = await (await request(`/feed?viewerId=${encodeURIComponent(bob.civicId)}`)).json()
  assert.equal(bobFeed.posts[0].id, post.id)

  const statusResponse = await request(`/profiles/${encodeURIComponent(alice.civicId)}`, 'PUT', sign(alice, {
    type: 'profile', profile: { ...profile('Alice'), status: 'Back at the plaza', theme: 'synthwave', cursor: 'crosshair', effect: 'stars' }
  }))
  assert.equal(statusResponse.status, 200)
  assert.equal((await statusResponse.json()).effect, 'stars')
  const updatedBobFeed = await (await request(`/feed?viewerId=${encodeURIComponent(bob.civicId)}`)).json()
  const statusPost = updatedBobFeed.posts.find(item => item.kind === 'status')
  assert.equal(statusPost.content, 'Back at the plaza')

  const reactionResponse = await request('/reactions', 'POST', sign(bob, { type: 'reaction', postId: post.id, reaction: 'like' }))
  assert.equal(reactionResponse.status, 200)
  assert.equal((await reactionResponse.json()).reactions[bob.civicId], 'like')

  const groupAction = sign(alice, { type: 'group', operation: 'create', name: 'Plaza Friends', description: 'Meet and share.' })
  const groupResponse = await request('/groups', 'POST', groupAction)
  assert.equal(groupResponse.status, 200)
  const group = await groupResponse.json()
  assert.equal(group.memberIds[0], alice.civicId)
  assert.equal((await (await request('/groups')).json()).length, 1)

  const replayResponse = await request('/groups', 'POST', groupAction)
  assert.equal(replayResponse.status, 409)

  const badSignature = sign(alice, { type: 'profile', profile: profile('Spoofed') })
  badSignature.signature = '00'.repeat(64)
  const forbiddenResponse = await request(`/profiles/${encodeURIComponent(alice.civicId)}`, 'PUT', badSignature)
  assert.equal(forbiddenResponse.status, 403)
})

test('friends can publish signed P-256 keys and exchange encrypted mailbox messages', async () => {
  const alice = makeIdentity()
  const bob = makeIdentity()
  const aliceKey = makeP256PublicKey()
  const bobKey = makeP256PublicKey()

  const friendRequest = await request('/relationships', 'POST', sign(alice, {
    relationshipType: 'friend', operation: 'request', targetId: bob.civicId
  }))
  assert.equal(friendRequest.status, 200)
  const acceptRequest = await request('/relationships', 'POST', sign(bob, {
    relationshipType: 'friend', operation: 'accept', targetId: alice.civicId
  }))
  assert.equal(acceptRequest.status, 200)

  const aliceKeyResponse = await request('/messages/key', 'POST', sign(alice, {
    type: 'direct_message_key', peerId: bob.civicId, publicKey: aliceKey
  }))
  assert.equal(aliceKeyResponse.status, 200)
  const bobKeyResponse = await request('/messages/key', 'POST', sign(bob, {
    type: 'direct_message_key', peerId: alice.civicId, publicKey: bobKey
  }))
  assert.equal(bobKeyResponse.status, 200)

  const verifiedKeyResponse = await request('/messages/key/poll', 'POST', sign(bob, {
    type: 'direct_message_key_poll', peerId: alice.civicId
  }))
  const verifiedKey = await verifiedKeyResponse.json()
  assert.equal(verifiedKeyResponse.status, 200)
  assert.deepEqual(verifiedKey.publicKey, aliceKey)
  assert.equal(verifiedKey.identityPublicKey, alice.publicKeyHex)
  assert.equal(verifiedKey.signedPayload.actorId, alice.civicId)

  const messageId = crypto.randomUUID()
  const ciphertext = Buffer.alloc(32, 7).toString('base64url')
  const iv = crypto.randomBytes(12).toString('base64url')
  const sendResponse = await request('/messages/send', 'POST', sign(alice, {
    type: 'direct_message',
    recipientId: bob.civicId,
    messageId,
    envelope: { ciphertext, iv, senderPublicKey: aliceKey }
  }))
  assert.equal(sendResponse.status, 202)
  const queued = await sendResponse.json()
  assert.equal(queued.messageId, messageId)
  assert.ok(queued.expiresAt > Date.now())

  const pollResponse = await request('/messages/poll', 'POST', sign(bob, {
    type: 'direct_message_poll', senderId: alice.civicId
  }))
  const polled = await pollResponse.json()
  assert.equal(pollResponse.status, 200)
  assert.equal(polled.messages.length, 1)
  assert.equal(polled.messages[0].id, messageId)
  assert.equal(polled.messages[0].envelope.ciphertext, ciphertext)

  const secondPoll = await request('/messages/poll', 'POST', sign(bob, {
    type: 'direct_message_poll', senderId: alice.civicId
  }))
  assert.equal((await secondPoll.json()).messages[0].id, messageId)

  const ackResponse = await request('/messages/ack', 'POST', sign(bob, {
    type: 'direct_message_ack', senderId: alice.civicId, messageIds: [messageId]
  }))
  assert.deepEqual(await ackResponse.json(), { acknowledged: 1 })
  const thirdPoll = await request('/messages/poll', 'POST', sign(bob, {
    type: 'direct_message_poll', senderId: alice.civicId
  }))
  assert.deepEqual((await thirdPoll.json()).messages, [])

  const stranger = makeIdentity()
  const strangerKeyResponse = await request('/messages/key', 'POST', sign(stranger, {
    type: 'direct_message_key', peerId: bob.civicId, publicKey: makeP256PublicKey()
  }))
  assert.equal(strangerKeyResponse.status, 403)
})
