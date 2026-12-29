// The terminal's page and the way to its shell. Home Assistant asks who you are before it passes you on
// (https://developers.home-assistant.io/docs/apps/presentation#ingress), so only its address gets in here:
// other apps are on the same network. It says which groups you are in, and only administrators may go on.
// Supervisors before 2026.10.4 don't say, and older ones let everybody through, so they are refused.
import { createHash, randomBytes } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { ENDED, leave, openShell } from './shell.js'

const { PORT = 8099, HOST = '0.0.0.0', LET_IN = '172.30.32.2', FONT_SIZE = '15', TMUX_WINDOWS = 'false' } = process.env
const COMMAND = TMUX_WINDOWS === 'true' ? ['tmux', '-u', 'new', '-A', '-s', 'homeassistant'] : ['bash']
const BEAT = 15000 // ms
// The shell gets the rest of the environment.
for (const name of ['PORT', 'HOST', 'LET_IN', 'FONT_SIZE', 'TMUX_WINDOWS']) delete process.env[name]

// ---- Files: read once, so no address can lead to any other. Home Assistant compresses them. Their
// addresses change with what is in them, so a browser may keep them for good.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
const read = [], here = dirname(fileURLToPath(import.meta.url)), sum = createHash('sha256')
for (const [at, folder] of [['', join(here, 'public')], ['bloodterm/', dirname(fileURLToPath(import.meta.resolve('bloodterm')))]]) {
  for (const name of readdirSync(folder, { recursive: true }).sort()) {
    const type = TYPES[extname(name)]
    if (!type) continue
    const body = readFileSync(join(folder, name))
    sum.update(name).update(body)
    read.push([at + name, { type, body }])
  }
}
// Only a page that this server gave out may open the shell. It gives this as the WebSocket's protocol, as an
// address ends up in logs. A page of another origin can't read it from there.
const KEY = randomBytes(24).toString('hex')
const version = sum.digest('hex').slice(0, 16), files = new Map(read.map(([name, file]) => [`/${version}/${name}`, file]))
const page = files.get(`/${version}/index.html`).body.toString().replaceAll('{files}', version).replace('{fontSize}', String(Number(FONT_SIZE) || 15)).replace('{tmux}', String(TMUX_WINDOWS === 'true')).replace('{key}', KEY)
const HEADERS = new Map(Object.entries({
  'content-security-policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
}))

const administrator = (req) => String(req.headers['x-remote-user-groups'] ?? '').split(',').some((group) => group.trim() === 'system-admin')
const REFUSED = '<!doctype html><meta charset="utf-8"><title>Terminal</title><p style="font: 16px system-ui; max-width: 40em; margin: 2em">Only Home Assistant administrators can open this terminal. If you are an administrator, update Home Assistant and Supervisor, then open this page again.'
const server = createServer((req, res) => {
  if (!administrator(req)) return res.writeHead(403, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(REFUSED)
  const [path] = req.url.split('?'), file = files.get(path)
  res.setHeaders(HEADERS)
  if (path === '/') return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(page)
  if (!file) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': file.type, 'content-length': file.body.length, 'cache-control': 'private, max-age=31536000, immutable' }).end(file.body)
})

// ---- The shell: one, which every page shows.
let shell = null
const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 << 20 })
const visit = async (ws, asked) => {
  const view = asked.get('view')
  ws.alive = true
  ws.on('message', () => { ws.alive = true })
  if (!shell) {
    if (!asked.has('start')) return leave(ws, ENDED)
    const mine = shell = openShell(COMMAND, view, () => { if (shell === mine) shell = null })
  }
  const its = shell
  try { (await its).join(ws, view) } catch (e) {
    console.error(e)
    if (shell === its) shell = null
    leave(ws, { ended: 'Could not start a shell' })
  }
}
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {})
  const [path, asked] = req.url.split('?')
  if (path !== '/shell' || !administrator(req)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return socket.destroySoon()
  }
  const params = new URLSearchParams(asked)
  sockets.handleUpgrade(req, socket, head, (ws) => {
    ws.on('error', () => {}) // ws closes it by itself
    if (req.headers['sec-websocket-protocol'] === KEY) visit(ws, params)
    else leave(ws, { old: true }) // from before the app started
  })
})
// Nobody else gets as far as asking.
server.on('connection', (socket) => { if (socket.remoteAddress !== LET_IN) socket.destroy() })
// A page that says nothing between two beats is gone, or asleep in a pocket: it can come back later.
setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate()
    ws.alive = false
    ws.send('{}')
  }
}, BEAT)
process.on('SIGTERM', () => process.exit(0))
server.listen(PORT, HOST, () => console.log('The terminal is ready'))
