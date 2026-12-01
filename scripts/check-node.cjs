'use strict'

const majorVersion = Number(process.versions.node.split('.')[0])
if (!Number.isInteger(majorVersion) || majorVersion < 22) {
  console.error(`Civicverse requires Node.js 22 or newer; found ${process.versions.node}.`)
  process.exitCode = 1
}
