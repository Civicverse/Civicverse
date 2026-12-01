'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { toString } = require('../index')

test('formats unsigned IPv4 integers in network byte order', () => {
  assert.equal(toString(0x7f000001), '127.0.0.1')
  assert.equal(toString(0xffffffff), '255.255.255.255')
})

test('rejects invalid IPv4 integer inputs', () => {
  for (const value of [-1, 0x100000000, 1.5, NaN, '2130706433']) {
    assert.throws(() => toString(value), RangeError)
  }
})
