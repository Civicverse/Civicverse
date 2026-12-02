import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  getAvatarBackdropMimeType,
  getAvatarBackdropStorageKey
} from '../lib/localAvatarBackdrop.ts';

test('creates separate local backdrop keys for each CivicID', () => {
  assert.notEqual(getAvatarBackdropStorageKey('did:civic:alice'), getAvatarBackdropStorageKey('did:civic:bob'));
  assert.equal(getAvatarBackdropStorageKey('did:civic:alice'), 'avatar-room:did%3Acivic%3Aalice');
});

test('accepts animated GIF and supported avatar video MIME types', () => {
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.gif', type: 'image/gif' }), 'image/gif');
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.mp4', type: 'video/mp4' }), 'video/mp4');
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.webm', type: 'video/webm' }), 'video/webm');
});

test('infers supported formats when Windows does not provide a MIME type', () => {
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.GIF', type: '' }), 'image/gif');
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.MP4', type: '' }), 'video/mp4');
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.WebM', type: '' }), 'video/webm');
});

test('rejects unsupported and mismatched file types', () => {
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.png', type: 'image/png' }), null);
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.gif', type: 'image/png' }), null);
  assert.equal(getAvatarBackdropMimeType({ name: 'scene.mov', type: 'video/quicktime' }), null);
});
