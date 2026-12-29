import { openTerminal } from './bloodterm/terminal.js'

const $ = (id) => document.getElementById(id), main = document.querySelector('main'), sleep = (ms) => new Promise((r) => { setTimeout(r, ms) })
// Longer than the server's beat: after this much silence the connection is dead.
const SILENCE = 25000, FIRST_PAUSE = 500, LONGEST_PAUSE = 15000
const remember = (what) => { try { sessionStorage.setItem('bloodterm', what) } catch { /* Then a new shell starts. */ } }
const remembered = () => { try { const what = sessionStorage.getItem('bloodterm'); sessionStorage.removeItem('bloodterm'); return what } catch { return null } }
// `wanted`: a new shell may start, if none runs.
// A page that a reload gave out and that still isn't the right one came from a cache: no use in loading it again at once.
let right = performance.getEntriesByType('navigation')[0]?.type !== 'reload'
let socket, joined = false, ended = false, wanted = remembered() !== 'ended', sizeIsOurs = true, heard = 0, pause = FIRST_PAUSE, timer

const send = (data) => { if (joined && socket.readyState === WebSocket.OPEN) socket.send(data) }
// What fits here, and what programs may ask about: a cell's size in dots of the screen, and the colours.
const view = () => {
  const { width, height } = term.cell, { ink, base, cursor, ansi } = term.theme
  return { ...term.fits, cell: { width: width * devicePixelRatio, height: height * devicePixelRatio }, theme: { ink, base, cursor, ansi } }
}
const tellView = () => { if (joined) send(JSON.stringify({ view: view() })) }

const term = window.term = await openTerminal($('term'), {
  fontSize: Number(main.dataset.fontSize),
  // A line in a log could put something into the clipboard. tmux needs it for what its own mouse selects, and
  // keeps such lines to itself (.tmux.conf).
  programCopies: main.dataset.tmux === 'true',
  // The server decides the size, as several pages can show the same shell.
  autofit: false,
  onFit: () => { if (sizeIsOurs) tellView() },
  // The server also answers programs, with or without a page.
  onData: (bytes, from) => { if (from === 'user') send(bytes) },
  // The terminal takes every key, so one has to lead out of it.
  onKey: (e) => { if (e.key !== 'F6' || !e.shiftKey) return; if (e.type === 'keydown') { e.preventDefault(); document.activeElement.blur() } return false },
  onModifiers: (bits) => $('ctrl').setAttribute('aria-pressed', String(!!(bits & 4))),
})

function connect() {
  clearTimeout(timer)
  socket?.close()
  joined = ended = false
  heard = Date.now()
  $('again').hidden = true
  const asked = new URLSearchParams({ view: JSON.stringify(view()), ...(wanted && { start: 1 }) }), to = new URL(`shell?${asked}`, location.href)
  to.protocol = to.protocol.replace('http', 'ws')
  const mine = socket = new WebSocket(to, [main.dataset.key])
  mine.binaryType = 'arraybuffer'
  // One message after the other, each when the terminal is done with those before.
  let turn = Promise.resolve(), done = 0, screen = null, had = 0, last = {}
  const tell = () => { if (mine.readyState === WebSocket.OPEN) mine.send(JSON.stringify({ done })); done = 0 }
  const take = async (data) => {
    if (mine !== socket) return
    if (typeof data === 'string') {
      const now = JSON.parse(data)
      if (now.ended || now.old) { last = now; if (now.ended) right = true; return }
      if (now.screen) { screen = new Uint8Array(now.screen); had = 0; return }
      // Without a size it is the server's beat, which wants an answer.
      if (!now.cols) return tell()
      sizeIsOurs = now.yours
      return term.resize(now.cols, now.rows)
    }
    const bytes = new Uint8Array(data)
    // First comes the screen as it is, in parts, then what the shell prints from then on.
    if (joined) term.write(bytes)
    else {
      screen.set(bytes, had)
      had += bytes.length
      if (had === screen.length) {
        term.restore(screen)
        screen = null
        joined = right = true
        wanted = false
        pause = FIRST_PAUSE
        $('note').textContent = ''
        if (sizeIsOurs) tellView()
      }
      // The server doesn't wait for this, but it shows that the page is there.
      return tell()
    }
    while (term.waiting && mine === socket) await sleep(5)
    done += bytes.length
    if (done >= 1 << 16) tell()
  }
  mine.onmessage = ({ data }) => { heard = Date.now(); turn = turn.then(() => take(data)) }
  mine.onclose = () => turn.finally(() => {
    if (mine !== socket) return
    joined = false
    // The app has started anew since this page was loaded, so its shell is gone too.
    if (last.old) {
      remember('ended')
      if (right) return location.reload()
      $('note').textContent = 'Reconnecting…'
      timer = setTimeout(() => location.reload(), LONGEST_PAUSE)
      return
    }
    ended = !!last.ended
    $('again').hidden = !ended
    $('note').textContent = ended ? last.ended : 'Reconnecting…'
    if (!ended) { timer = setTimeout(look, pause); pause = Math.min(pause * 2, LONGEST_PAUSE) }
  })
}
// A phone cuts the line of a page that nobody looks at. It comes back when somebody does.
const silent = () => Date.now() - heard > SILENCE
const look = () => { if (!document.hidden && !ended && (socket.readyState === WebSocket.CLOSED || silent())) connect() }
document.addEventListener('visibilitychange', look)
addEventListener('online', look)
setInterval(() => { if (socket.readyState !== WebSocket.CLOSED && silent()) look() }, 5000)
// The page used last decides the size.
for (const kind of ['focus', 'pointerdown', 'keydown']) addEventListener(kind, () => { if (!sizeIsOurs) tellView() }, true)

const again = () => { wanted = true; connect(); term.focus() }
$('again').onclick = again
$('term').addEventListener('keydown', (e) => { if (ended && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); again() } }, true)
for (const b of document.querySelectorAll('nav button')) {
  // The phone's keyboard stays as it is, open or closed.
  for (const kind of ['pointerdown', 'mousedown']) b.addEventListener(kind, (e) => e.preventDefault())
  b.onclick = () => { if (b.dataset.key) term.key(b.dataset.key, Number(b.dataset.held ?? 0)); else term.holdModifiers(term.modifiers ^ 4) }
}
// What the mouse has selected is copied, as in Home Assistant's other terminals.
let byMouse = false
$('term').addEventListener('mousedown', () => { byMouse = true })
addEventListener('mouseup', () => { if (byMouse && term.state.selected) void term.copy(); byMouse = false })

// A phone lays its keyboard over a page in another one's frame instead of making it smaller. Such a frame may
// also end behind the browser's address bar, as Home Assistant's does. Only the outermost page knows what is in sight.
let outer = window
try { if (window.top.document) outer = window.top } catch { /* Another site's. */ }
const seen = outer.visualViewport, { style: fits } = document.querySelector('main')
const BAR = 150 // px, more than an address bar: a page that scrolls further is one to scroll through
// What the page around this one keeps clear at the bottom, for the phone's own bar. Chrome on Android leaves it
// out of what the keyboard covers, so there it counts then too.
let clear = 0
function fit() {
  if (seen.scale !== 1) return
  if (outer === window) scrollTo(0, 0)
  let y = 0, below = 0
  for (let w = window; w !== outer; w = w.parent) {
    const { paddingTop, paddingBottom } = w.parent.getComputedStyle(w.frameElement)
    y += w.frameElement.getBoundingClientRect().top + parseFloat(paddingTop)
    below += parseFloat(paddingBottom)
  }
  const keyboard = seen.height < outer.innerHeight - 1
  if (!keyboard) clear = below
  const end = seen.offsetTop + seen.height - y - (!keyboard || /Android/.test(navigator.userAgent) ? clear : 0)
  const from = Math.max(0, seen.offsetTop - y), high = Math.min(innerHeight, end) - from, fills = outer !== window && outer.document.documentElement.scrollHeight - outer.innerHeight < BAR
  const covered = (keyboard || fills) && high > 99 && high < innerHeight - 1
  fits.height = covered ? `${high}px` : ''
  fits.marginTop = covered && from ? `${from}px` : ''
}
const follow = (on) => { for (const kind of ['resize', 'scroll']) for (const it of new Set([seen, outer])) it[on ? 'addEventListener' : 'removeEventListener'](kind, fit) }
follow(true)
// Home Assistant's page lives on when it takes this frame away, and would keep all of the terminal in memory.
addEventListener('pagehide', () => follow(false))
addEventListener('pageshow', (e) => { if (e.persisted) follow(true) })
addEventListener('resize', fit)
fit()
if (matchMedia('(hover: hover) and (pointer: fine)').matches) term.focus()
connect()
