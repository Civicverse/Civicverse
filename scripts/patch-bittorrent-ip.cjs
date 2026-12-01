'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

const repositoryRoot = path.resolve(__dirname, '..')
const trackerRoot = path.join(repositoryRoot, 'node_modules', 'bittorrent-tracker')
const trackerPackagePath = path.join(trackerRoot, 'package.json')
const shimRoot = path.join(repositoryRoot, 'packages', 'ip-compat')

if (!fs.existsSync(trackerPackagePath)) {
  throw new Error('bittorrent-tracker is missing; cannot apply the safe IP compatibility shim.')
}

const trackerPackage = JSON.parse(fs.readFileSync(trackerPackagePath, 'utf8'))
if (trackerPackage.version !== '11.2.3') {
  throw new Error(`Unsupported bittorrent-tracker version ${trackerPackage.version}; review its IP usage before installing.`)
}

const trackerRequire = createRequire(path.join(trackerRoot, 'server.js'))
const resolvedIpPath = trackerRequire.resolve('ip')
let ipPackageRoot = path.dirname(resolvedIpPath)
while (ipPackageRoot !== path.dirname(ipPackageRoot) &&
       !fs.existsSync(path.join(ipPackageRoot, 'package.json'))) {
  ipPackageRoot = path.dirname(ipPackageRoot)
}
const ipPackagePath = path.join(ipPackageRoot, 'package.json')
if (!fs.existsSync(ipPackagePath) || JSON.parse(fs.readFileSync(ipPackagePath, 'utf8')).name !== 'ip') {
  throw new Error('Could not locate bittorrent-tracker’s resolved IP package.')
}

const shimPackage = JSON.parse(fs.readFileSync(path.join(shimRoot, 'package.json'), 'utf8'))
if (ipPackageRoot !== shimRoot) {
  const nodeModulesRoot = path.join(repositoryRoot, 'node_modules')
  const relativePath = path.relative(nodeModulesRoot, ipPackageRoot)
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error('Refusing to patch an IP package outside this repository’s node_modules.')
  }
  fs.rmSync(ipPackageRoot, { recursive: true, force: true })
  fs.mkdirSync(ipPackageRoot, { recursive: true })
  fs.copyFileSync(path.join(shimRoot, 'index.js'), path.join(ipPackageRoot, 'index.js'))
  fs.writeFileSync(ipPackagePath, JSON.stringify(shimPackage, null, 2) + '\n')
}

const ipCompatibility = trackerRequire('ip')
if (ipCompatibility.toString(0x7f000001) !== '127.0.0.1') {
  throw new Error('The IP compatibility shim failed its IPv4 formatting check.')
}

console.log('[postinstall] Applied safe bittorrent-tracker IP compatibility shim.')
