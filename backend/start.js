const { spawn } = require('node:child_process')
const path = require('node:path')

const services = [
  { name: 'API Server', script: 'index.js', restartDelay: 1000 },
  { name: 'Multiplayer Server', script: 'multiplayer-server.js', restartDelay: 1000 },
  { name: 'Vault Node', script: path.join('services', 'vault-node.js'), restartDelay: 1000 }
]
const children = new Set()
const restartTimers = new Set()
let shuttingDown = false

function startService(service) {
  if (shuttingDown) return

  const startedAt = Date.now()
  const child = spawn(process.execPath, [path.join(__dirname, service.script)], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit'
  })
  children.add(child)
  console.log(`[Supervisor] Started ${service.name} (pid ${child.pid}).`)

  child.on('error', error => {
    console.error(`[Supervisor] Could not start ${service.name}:`, error)
  })
  child.once('close', (code, signal) => {
    children.delete(child)
    if (shuttingDown) return

    if (Date.now() - startedAt >= 60_000) service.restartDelay = 1000
    const delay = service.restartDelay
    service.restartDelay = Math.min(service.restartDelay * 2, 60_000)
    console.error(
      `[Supervisor] ${service.name} exited (${signal || `code ${code}`}); restarting in ${delay}ms.`
    )
    const timer = setTimeout(() => {
      restartTimers.delete(timer)
      startService(service)
    }, delay)
    restartTimers.add(timer)
  })
}

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[Supervisor] Received ${signal}; stopping services.`)
  for (const timer of restartTimers) clearTimeout(timer)
  restartTimers.clear()

  const activeChildren = [...children]
  for (const child of activeChildren) child.kill('SIGTERM')
  await Promise.all(activeChildren.map(child => new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve()
      return
    }
    child.once('close', resolve)
  })))
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))

console.log('Starting Civicverse services...')
for (const service of services) startService(service)
