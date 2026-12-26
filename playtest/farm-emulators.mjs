// Starts the official Firebase Auth and Firestore emulators for project `demo-tillwick` on free ports, and stops them.
// Used by farm-rules.mjs, farm-accounts-server.mjs and farm-accounts.mjs. Run alone to keep them up: node playtest/farm-emulators.mjs
// Needs Java 21+. First run downloads firebase-tools@15.40.0 (npm) and the emulator jars (Google). Never logs in, no credentials.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { freePort, ROOT, sleep, waitForPort } from './lib.mjs'

export const PROJECT_ID = 'demo-tillwick'
const FIREBASE_TOOLS = 'firebase-tools@15.40.0'

function javaMajor(javaExe) {
  const r = spawnSync(javaExe, ['-version'], { encoding: 'utf8' })
  const m = /version "(\d+)(?:\.(\d+))?/.exec(`${r.stderr ?? ''}${r.stdout ?? ''}`)
  if (r.error || !m) return 0
  return m[1] === '1' ? Number(m[2]) : Number(m[1])
}

/** Returns { home | null, major } of the first Java 21+ found: JAVA_HOME, PATH, then the usual Windows folders. */
export function findJava() {
  const exe = process.platform === 'win32' ? 'java.exe' : 'java'
  const candidates = []
  if (process.env.JAVA_HOME) candidates.push({ home: process.env.JAVA_HOME, exe: path.join(process.env.JAVA_HOME, 'bin', exe) })
  candidates.push({ home: null, exe: 'java' })
  if (process.platform === 'win32') {
    for (const base of ['C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java']) {
      if (!existsSync(base)) continue
      for (const d of readdirSync(base).sort().reverse()) candidates.push({ home: path.join(base, d), exe: path.join(base, d, 'bin', exe) })
    }
  }
  for (const c of candidates) {
    const major = javaMajor(c.exe)
    if (major >= 21) return { home: c.home, major }
  }
  throw new Error('Firebase emulators need Java 21 or newer. Set JAVA_HOME to a JDK 21+, or install one (Eclipse Adoptium).')
}

/** Every process below `pid`. */
function descendants(pid) {
  const rows = (spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).stdout ?? '').trim().split('\n')
  const pairs = rows.map((row) => row.trim().split(/\s+/).map(Number))
  const found = [pid]
  for (const parent of found) for (const [child, ppid] of pairs) if (ppid === parent) found.push(child)
  return found.slice(1)
}

function killTree(child, signal = 'SIGTERM') {
  if (process.platform === 'win32') {
    if (child.exitCode === null && child.signalCode === null) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  // The child leads its own process group (detached, below), which reaches npx and the Firebase CLI, also once npx has
  // exited. Java runs in a group of its own: the CLI stops it on SIGTERM, but a SIGKILL has to be sent to it directly.
  const pids = [-child.pid, ...(signal === 'SIGKILL' ? descendants(child.pid) : [])]
  for (const pid of pids) {
    try { process.kill(pid, signal) } catch { /* already gone */ }
  }
}

/** @returns {Promise<{authPort:number, firestorePort:number, projectId:string, env:Record<string,string>, stop():Promise<void>}>} */
export async function startEmulators({ timeoutMs = 300_000 } = {}) {
  const java = findJava()
  const [authPort, firestorePort, hubPort, loggingPort] = [await freePort(), await freePort(), await freePort(), await freePort()]
  const dir = path.join(ROOT, 'playtest', 'out', `emulators-${authPort}`)
  mkdirSync(dir, { recursive: true })
  const configPath = path.join(dir, 'firebase.json')
  writeFileSync(
    configPath,
    JSON.stringify({
      firestore: { rules: path.join(ROOT, 'firestore.rules').replace(/\\/g, '/') },
      emulators: {
        singleProjectMode: true,
        auth: { host: '127.0.0.1', port: authPort },
        firestore: { host: '127.0.0.1', port: firestorePort },
        hub: { host: '127.0.0.1', port: hubPort },
        logging: { host: '127.0.0.1', port: loggingPort },
        ui: { enabled: false },
      },
    }),
  )
  const env = { ...process.env, CI: '1', NO_UPDATE_NOTIFIER: '1', FIREBASE_CLI_EXPERIMENTS: '', FIREBASE_ANALYTICS_OPT_OUT: '1' }
  if (java.home) {
    env.JAVA_HOME = java.home
    env.PATH = `${path.join(java.home, 'bin')}${path.delimiter}${env.PATH ?? env.Path ?? ''}`
  }
  const args = ['--yes', FIREBASE_TOOLS, 'emulators:start', '--only', 'auth,firestore', '--project', PROJECT_ID, '--config', configPath]
  // Run npm's own npx script with node: no shell, so the pid is the root of the tree that stop() kills.
  const npxCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js')
  const [cmd, cmdArgs, shell] = existsSync(npxCli) ? [process.execPath, [npxCli, ...args], false] : ['npx', args, true]
  const child = spawn(cmd, cmdArgs, { cwd: ROOT, env, shell, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  // In its own group the child no longer gets the terminal's Ctrl-C or a CI's SIGTERM, so pass both on by exiting.
  process.once('exit', () => killTree(child))
  process.once('SIGINT', () => process.exit(130))
  process.once('SIGTERM', () => process.exit(143))
  let log = ''
  const keep = (c) => {
    log += String(c)
    if (log.length > 20_000) log = log.slice(-20_000)
  }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const stop = async () => {
    killTree(child)
    const gone = await Promise.race([exited.then(() => true), sleep(8000)])
    if (!gone) killTree(child, 'SIGKILL')
  }
  try {
    const early = exited.then(() => {
      throw new Error('emulator process exited before it was ready')
    })
    early.catch(() => {})
    const ready = (async () => {
      const deadline = Date.now() + timeoutMs
      while (!/All emulators ready/i.test(log)) {
        if (Date.now() > deadline) throw new Error(`emulators not ready after ${timeoutMs} ms`)
        await sleep(250)
      }
      await waitForPort(authPort, 30_000)
      await waitForPort(firestorePort, 30_000)
    })()
    await Promise.race([ready, early])
  } catch (error) {
    await stop()
    throw new Error(`${error.message}\n--- emulator output (tail) ---\n${log.slice(-3000)}`)
  }
  return {
    authPort,
    firestorePort,
    projectId: PROJECT_ID,
    env: {
      FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${authPort}`,
      FIRESTORE_EMULATOR_HOST: `127.0.0.1:${firestorePort}`,
      FIREBASE_PROJECT_ID: PROJECT_ID,
    },
    stop,
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const emu = await startEmulators()
  console.log(`emulators up: auth ${emu.authPort}, firestore ${emu.firestorePort}, project ${emu.projectId}. Ctrl-C stops them.`)
  await new Promise(() => {})
}
