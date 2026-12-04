import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const raw = process.env.MYVITA_DESKTOP_ORIGIN
if (!raw) {
  console.error('Define MYVITA_DESKTOP_ORIGIN com a origem HTTPS publicada do myVita antes do build.')
  process.exit(1)
}

let origin
try {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      ['localhost', '127.0.0.1'].includes(url.hostname) || url.hostname.endsWith('.invalid')) {
    throw new Error('A origem deve ser HTTPS, pública e sem caminho, credenciais, query ou fragmento.')
  }
  origin = url.origin
} catch (error) {
  console.error(`MYVITA_DESKTOP_ORIGIN inválida: ${error.message}`)
  process.exit(1)
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const frontend = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' })
if (frontend.status !== 0) process.exit(frontend.status ?? 1)

const overlay = JSON.stringify({
  build: { frontendDist: origin },
  app: { windows: [{ label: 'main', title: 'myVita', url: origin, width: 1280, height: 820, minWidth: 860, minHeight: 600, center: true }] },
})
const tauri = spawnSync(path.join(root, 'node_modules', '.bin', 'tauri'), ['build', '--config', overlay], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, MYVITA_DESKTOP_ORIGIN: origin },
})
process.exit(tauri.status ?? 1)
