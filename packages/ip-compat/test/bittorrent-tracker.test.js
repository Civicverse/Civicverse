'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const test = require('node:test')

test('formats an IPv4 address in a UDP tracker announce', async () => {
  const trackerLib = path.resolve(__dirname, '../../../node_modules/bittorrent-tracker/lib')
  const [{ default: parseUdp }, common] = await Promise.all([
    import(pathToFileURL(path.join(trackerLib, 'server', 'parse-udp.js')).href),
    import(pathToFileURL(path.join(trackerLib, 'common.js')).href)
  ])
  const packet = Buffer.alloc(98)
  Buffer.from(common.CONNECTION_ID).copy(packet)
  packet.writeUInt32BE(common.ACTIONS.ANNOUNCE, 8)
  packet.writeUInt32BE(1, 12)
  packet.writeUInt32BE(common.EVENTS.started, 80)
  packet.writeUInt32BE(0x7f000001, 84)
  packet.writeUInt16BE(6881, 96)

  assert.equal(parseUdp(packet, { address: '192.0.2.1', port: 4000 }).ip, '127.0.0.1')
})
