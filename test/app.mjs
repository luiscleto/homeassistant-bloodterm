// The app's server and page, in a frame like Home Assistant's: node test/app.mjs
// Needs `npm ci` in bloodterm/app, Chromium, tmux, and bloodterm's repository beside this one (or at $BLOODTERM) for its test browser.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'

const here = new URL('..', import.meta.url).pathname, app = join(here, 'bloodterm/app')
const { launch, sleep } = await import(join(process.env.BLOODTERM ?? join(here, '../bloodterm'), 'test/browser.mjs'))
const { WebSocket: Client, WebSocketServer } = createRequire(join(app, 'server.js'))('ws')
const cache = join(homedir(), '.cache/bloodterm-test'); mkdirSync(cache, { recursive: true })
const HOME = mkdtempSync(join(cache, 'ha-')); writeFileSync(join(HOME, '.bashrc'), "PS1='$ '\n")
let bad = 0, count = 0
const ok = (what, right, more = '') => { count++; if (!right) { bad++; console.log(`BAD ${what}`, more) } }
const started = []
const start = async (port, more = {}) => {
  const { PATH } = process.env, p = spawn(process.execPath, [join(app, 'server.js')], { cwd: HOME, env: { PATH, HOME, TMUX_TMPDIR: HOME, PORT: port, HOST: '127.0.0.1', LET_IN: '127.0.0.1', FONT_SIZE: '15', ...more } })
  started.push(p); p.stderr.on('data', (d) => console.log(`server: ${d}`))
  await new Promise((r) => { p.stdout.once('data', r) })
  return p
}
// Home Assistant's way in, with its page around ours. Like the real one, it takes each message and passes it on,
// but not why a connection was closed. `lines.stale`: a cache in between that keeps the page.
const BASE = '/api/hassio_ingress/token/'
const AROUND = `<!doctype html><meta name="viewport" content="width=device-width"><style>body { margin: 0 } html { height: 100vh } header { height: 40px } iframe { display: block; border: 0; width: 100%; height: calc(100vh - 40px) }</style><header></header><iframe src="${BASE}"></iframe>`
const way = (port, to) => {
  const pass = (q) => ({ host: '127.0.0.1', port: to, path: `/${q.url.slice(BASE.length)}`, method: q.method, headers: { ...q.headers, ...(s.groups && { 'x-remote-user-groups': s.groups }) } })
  const sockets = new WebSocketServer({ noServer: true }), s = createServer((q, r) => { s.loads++; if (s.stale) return r.setHeader('content-type', 'text/html').end(s.stale); if (!q.url.startsWith(BASE)) return r.setHeader('content-type', 'text/html').end(AROUND); request(pass(q), (a) => { if (q.url === BASE) { let all = ''; a.on('data', (d) => { all += d }); a.on('end', () => { s.page = all }) } r.writeHead(a.statusCode, a.headers); a.pipe(r) }).on('error', () => r.writeHead(502).end()).end() })
  s.on('upgrade', (q, c, head) => {
    c.on('error', () => {}); s.lines.add(c)
    const { path, headers } = pass(q), u = new Client(`ws://127.0.0.1:${to}${path}`, headers['sec-websocket-protocol'], { headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !/^(sec-|upgrade|connection)/.test(k))) })
    u.on('error', () => c.destroy())
    u.on('open', () => { u.pause(); sockets.handleUpgrade(q, c, head, (w) => {
      for (const [a, b] of [[u, w], [w, u]]) { a.on('error', () => {}); a.on('message', (m, binary) => b.send(m, { binary })); a.on('close', () => b.close(1000)) }
      u.resume()
    }) })
  })
  s.groups = 'system-users,system-admin'; s.lines = new Set(); s.loads = 0; s.listen(port, '127.0.0.1')
  return s
}
const first = 21000 + process.pid % 20000, [A, WA, B, WB, C] = [0, 1, 2, 3, 4].map((n) => first + n)
let server = await start(A)
const [, lines, , browser] = await Promise.all([start(B, { TMUX_WINDOWS: 'true' }), way(WA, A), way(WB, B), launch({ gpu: process.argv.includes('--gpu') }), start(C, { LET_IN: '172.30.32.2' })])
const PHONE = { width: 412, height: 800, scale: 2, touch: true, agent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile' }, READY = `window.term && document.querySelector('#note').textContent === ''`
const visit = async (port, size) => { const p = await browser.open(`http://127.0.0.1:${port}${BASE}`, size); await p.until(READY); return p }
const enter = async (p, line) => { await p.run('term.focus()'); await p.type(line); await p.key('Enter') }
try {
  // ---- Who gets in
  const ADMIN = { 'x-remote-user-groups': 'system-admin' }, status = await fetch(`http://127.0.0.1:${C}/`, { headers: ADMIN }).then((r) => r.status, () => 'none'); ok('nobody but Home Assistant gets the page', status === 'none', status)
  const refused = await new Promise((r) => { const c = new Client(`ws://127.0.0.1:${C}/shell?start=1&view={}`, { headers: ADMIN }); c.on('open', () => r(false)); c.on('error', () => r(true)) }); ok('nor the shell', refused)
  const page = async (headers) => { const r = await fetch(`http://127.0.0.1:${A}/`, { headers }); return [r.status, await r.text()] }, [, html] = await page(ADMIN), key = /data-key="(\w+)"/.exec(html)[1]
  // What a connection is told: refused, a last word, or let in.
  const knock = (key, headers) => new Promise((r) => { const c = new Client(`ws://127.0.0.1:${A}/shell?start=1&view={}`, key, { headers }); c.on('error', () => r('refused')); c.on('message', (m, binary) => { c.terminate(); r(!binary && JSON.parse(m).old ? 'old' : 'in') }); setTimeout(() => r('open'), 1500) })
  for (const [who, headers] of [['whose groups nobody told', {}], ['who is no administrator', { 'x-remote-user-groups': 'system-users' }], ['of a group with a similar name', { 'x-remote-user-groups': 'system-administrators,not-system-admin' }]]) {
    const [code, text] = await page(headers); ok(`somebody ${who} gets neither the page nor the shell`, code === 403 && !text.includes(key) && await knock(key, headers) === 'refused', code)
  }
  ok('a page that was not given out here gets no shell', await knock([], ADMIN) === 'old' && await knock('00', ADMIN) === 'old')
  const files = () => readdirSync(`/proc/${server.pid}/fd`).length, had = files()
  const many = Array.from({ length: 100 }, () => { const c = connect({ port: A, host: '127.0.0.1', allowHalfOpen: true }); c.on('error', () => {}); c.write('GET /shell HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'); return c })
  await sleep(700); ok('refused connections are gone at once', files() < had + 10, [had, files()]); many.forEach((c) => c.destroy())
  const paths = await Promise.all(['server.js', '../server.js', 'package.json', '%2e%2e/server.js'].map(async (f) => (await fetch(`http://127.0.0.1:${A}/${f}`, { headers: ADMIN })).status)); ok('no other file is given', paths.every((s) => s === 404), paths)

  // ---- On a phone
  const p = await visit(WA, PHONE)
  ok('the shell is there', await p.shows('$'))
  await enter(p, 'seq 3000; echo; echo see https://example.com/a')
  ok('it takes what is typed', await p.shows('see https'), await p.text())
  await p.run('document.activeElement.blur()')
  const at = await p.find('https://example', 4); await p.tap(at)
  ok('a tap on a link offers to open it', await p.soon(`[...document.querySelectorAll('button')].some((b) => /open/i.test(b.textContent) && b.checkVisibility())`))
  await p.key('Escape'); await sleep(400)
  await p.run(`window.seen = []; const e = term.debug.pane; (function look() { seen.push(e.scrollTop); if (seen.length < 90) requestAnimationFrame(look) })()`)
  await p.swipe([200, 250], 0, 300); await p.still()
  const { off, moved, high } = await p.run('const h = term.cell.height, all = seen.map((y) => Math.abs(y / h - Math.round(y / h))); return { off: all.filter((x) => x > .05).length, moved: Math.max(...seen) - Math.min(...seen), high: h }')
  ok('the history scrolls between rows', off > 5 && moved > 20 * high, { off, moved, high })
  await p.close()

  // ---- Away and back
  const q = await visit(WA, PHONE); await q.run('term.scrollTo?.(0)')
  ok('the history is there after a reload', await q.run('return term.state.rows') > 3000 && await q.shows('see https'), await q.run('return term.state.rows'))
  await enter(q, 'sleep 1; echo mean$((1+1))while'); await sleep(200)
  for (const c of lines.lines) c.destroy()
  ok('a lost line comes back by itself', await q.soon(READY, 6000) && await q.shows('mean2while', 6000), await q.text())
  const r = await visit(WA, { width: 1000, height: 600 }); await enter(r, 'echo both')
  ok('two pages show the same', await r.shows('\nboth') && await q.soon(`Array.from({ length: term.fits.rows + 1 }, (_, i) => term.debug.rowText(i).trimEnd()).includes('both')`), { q: await q.text(), r: await r.text() })
  ok('in the size of the one used last', await q.run('return term.size.cols') === await r.run('return term.fits.cols'))

  // ---- With the mouse
  await enter(r, 'clear; echo pick me'); await r.shows('pick me\n'); const word = await r.find('pick me')
  await r.run(`window.copied = ''; navigator.clipboard.writeText = async (t) => { copied = t }`); await r.click(word, { clickCount: 1 }); await r.mouse('mousePressed', word); await r.mouse('mouseMoved', await r.find('pick me', 6)); await r.mouse('mouseReleased', await r.find('pick me', 6))
  ok('what the mouse selects is copied', /pick m/.test(await r.run('await new Promise((r) => setTimeout(r, 200)); return copied')), await r.run('return copied'))

  await r.run(`copied = ''`); await enter(r, `printf '\\e]52;c;ZXZpbA==\\a'; echo sent$((1+1))`); await r.shows('sent2'); await sleep(300)
  ok('what is printed cannot reach the clipboard', await r.run('return copied') === '' && !await r.run(`return [...document.querySelectorAll('button')].some((b) => /Copy what/.test(b.textContent) && b.checkVisibility())`), await r.run('return copied'))

  // ---- A long history, whole and in parts that Home Assistant passes on
  await enter(r, `clear; awk 'BEGIN { for (i = 0; i < 11000; i++) { s = ""; for (j = 0; j < 60; j++) s = s sprintf("\\033[38;5;%dm%c%c", rand() * 256, 33 + rand() * 90, 33 + rand() * 90); print s "\\033[m" } }'; echo fin$((1+1))`); ok('a lot of output arrives', await r.shows('fin2', 25000))
  const parts = await new Promise((done) => { const all = []; let want; const c = new Client(`ws://127.0.0.1:${A}/shell?view=${encodeURIComponent('{"cols":125,"rows":40}')}`, key, { headers: ADMIN }); c.on('message', (m, bin) => { if (!bin) want = JSON.parse(m).screen ?? want; else all.push(m.length); if (want && all.reduce((a, b) => a + b, 0) >= want) { c.close(); done({ want, most: Math.max(...all), n: all.length }) } }) })
  ok('a long history comes in parts', parts.most <= 1 << 16 && parts.n > 1, parts)
  await r.close(); const s = await visit(WA, { width: 1000, height: 600 }); ok('and whole', await s.run('return term.state.rows') > 9999 && await s.shows('fin2'), await s.run('return term.state.rows'))

  // ---- A phone that fell asleep
  const asleep = new Client(`ws://127.0.0.1:${A}/shell?view={"cols":125,"rows":40}`, key, { headers: ADMIN }); let gone = false; asleep.on('close', () => { gone = true }); await sleep(500)
  const then = Date.now(); await enter(s, `seq 700000; echo awa$((1+1))ke`); ok('a page that says nothing holds up the others only for a moment', await s.shows('awa2ke', 20000) && Date.now() - then < 12000 && gone, [Date.now() - then, gone])

  // ---- With the keyboard alone
  await s.run('term.focus()'); await s.key('F6', 8); await s.key('Tab'); ok('Shift and F6 lead out of the terminal', await s.run(`return !document.querySelector('#term').contains(document.activeElement)`), await s.run('return document.activeElement.outerHTML.slice(0, 200)'))
  await s.run('term.focus()'); await s.key('Backspace')

  // ---- The end
  await enter(s, 'exit'); ok('the end is told', await s.soon(`!document.querySelector('#again').hidden`))
  await s.run('term.focus()'); await s.key('Enter'); ok('Enter starts a new shell, with an empty screen', await s.soon(READY) && await s.shows('$') && await s.run('return term.state.rows') < 100, await s.run('return term.state.rows'))
  server.kill(); await new Promise((r) => { server.on('exit', r) }); server = await start(A)
  ok('after a restart of the app it says that the shell has ended', await s.soon(`!document.querySelector('#again').hidden`, 8000), await s.run(`return document.querySelector('#note').textContent`))
  await s.click(await s.middle('#again')); ok('and the button starts one', await s.soon(READY) && await s.shows('$'))

  // ---- A cache that keeps the page from before a restart
  lines.stale = lines.page; server.kill(); await new Promise((r) => { server.on('exit', r) }); server = await start(A); await sleep(1500); lines.loads = 0; await sleep(3000)
  ok('an old page out of a cache is not loaded again and again', lines.loads < 3, lines.loads)
  lines.stale = null; await s.run('location.reload()'); await sleep(1500); ok('and the right one works', await s.soon(`!document.querySelector('#again').hidden || document.querySelector('#note').textContent === ''`, 8000), await s.run(`return document.querySelector('#note').textContent`))

  // ---- In Home Assistant's page
  const f = await browser.open(`http://127.0.0.1:${WA}/`, PHONE); await f.until(`frames[0]?.term && frames[0].document.querySelector('#note').textContent === ''`)
  const low = `frames[0].frameElement.getBoundingClientRect().top + frames[0].document.querySelector('nav').getBoundingClientRect().bottom`
  ok('the keys end where the screen does', Math.abs(await f.run(`return ${low}`) - 800) < 2, await f.run(`return ${low}`))

  await f.cmd('HeapProfiler.enable'); await f.run(`window.kept = new WeakRef(frames[0].term); frames[0].frameElement.remove(); await new Promise((r) => setTimeout(r, 500))`)
  for (let i = 0; i < 3; i++) { await f.cmd('HeapProfiler.collectGarbage'); await sleep(200) }
  ok('nothing of it stays in memory when the frame is gone', await f.run('return kept.deref() === undefined'))

  // ---- tmux
  const t = await visit(WB, PHONE); ok('with tmux, tmux is there', await t.shows('homeassis') || /0:|1:/.test(await t.text()), await t.text())
  await enter(t, 'echo $TMUX | cut -c1-1'); ok('and runs the shell', await t.shows('\n/'))
  ok('no page complained', [q, s, f, t].every((x) => !x.logs.some((l) => !/WebSocket|ERR_|50[0-9]|No available adapters/.test(l))), [q, s, f, t].flatMap((x) => x.logs))
} catch (e) { bad++; console.log(e) }
await browser.close(); spawn('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: HOME } })
await sleep(200); for (const p of started) p.kill(); await sleep(300); rmSync(HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
console.log(bad ? `${bad} of ${count} failed` : `${count} checks, all right`); process.exit(bad ? 1 : 0)
