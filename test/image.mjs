// Starts a built image whole, with a stand-in for the Supervisor: node test/image.mjs IMAGE [arm64|amd64]. Needs podman.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'

const [image, arch = 'amd64'] = process.argv.slice(2), name = `bloodterm-test-${process.pid}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0, count = 0
const ok = (what, right, more = '') => { count++; if (!right) { bad++; console.log(`BAD ${what}`, more) } }
const inside = (...line) => { const r = spawnSync('podman', ['exec', name, ...line], { encoding: 'utf8', timeout: 60000 }); return (r.stdout + r.stderr).trim() }
const options = { font_size: 17, tmux: false, packages: ['jo', 'no-such-package'], init_commands: ['echo s3cret(word', 'cd /tmp\necho "one  $PWD" > started', 'cat; false', 'echo last-one > /tmp/last'] }
const supervisor = createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ result: 'ok', data: q.url.endsWith('/options/config') ? options : {} })) })
await new Promise((r) => { supervisor.listen(0, '127.0.0.1', r) })
const start = () => {
  spawnSync('podman', ['run', '--rm', '-i', '--platform', `linux/${arch}`, '-v', `${name}:/data`, '--entrypoint', 'sh', image, '-c', 'cat > /data/options.json'], { input: JSON.stringify(options) })
  execFileSync('podman', ['run', '-d', '--rm', '--name', name, '--platform', `linux/${arch}`, '--network', 'pasta:-T,' + supervisor.address().port, '-v', `${name}:/data`, '--tmpfs', '/homeassistant',
  '-e', `SUPERVISOR_API=http://127.0.0.1:${supervisor.address().port}`, '-e', 'SUPERVISOR_TOKEN=secret', '-e', 'LET_IN=127.0.0.1', image], { encoding: 'utf8' })
}
const ready = async () => { for (let i = 0; i < 240; i++) { if (spawnSync('podman', ['logs', name], { encoding: 'utf8' }).stdout.includes('The terminal is ready')) return true; await sleep(500) } return false }
// Types lines in the shell as a page would, and gives what it shows.
const TYPE = `const { WebSocket } = require('/usr/share/bloodterm/node_modules/ws'); const headers = { 'x-remote-user-groups': 'system-admin' }; (async () => { const key = /data-key="(\\w+)"/.exec(await (await fetch('http://127.0.0.1:8099/', { headers })).text())[1], c = new WebSocket('ws://127.0.0.1:8099/shell?start=1&view=' + encodeURIComponent('{"cols":200,"rows":50}'), key, { headers }); let s = ''
c.on('message', (m, bin) => { if (bin) { s += m; if (s.includes('the' + 'end')) { console.log(s); process.exit() } } }); setTimeout(() => c.send(Buffer.from(process.argv[1] + '; echo the""end\\r')), 3000) })(); setTimeout(() => { console.log('NEVER'); process.exit() }, 40000)`
const types = (line) => inside('node', '-e', TYPE, line)
try {
  start(); ok('it starts', await ready(), spawnSync('podman', ['logs', name], { encoding: 'utf8' }))
  ok('the processor is right', inside('uname', '-m') === { arm64: 'aarch64', amd64: 'x86_64' }[arch], inside('uname', '-m'))
  const page = inside('curl', '-s', '-H', 'X-Remote-User-Groups: system-admin', 'http://127.0.0.1:8099/'); ok('the font size counts', page.includes('data-font-size="17"'), page.slice(0, 200))
  ok('a package from the settings is there, though another has a wrong name', /jo/.test(inside('which', 'jo')))
  ok('commands ran at the start, and one that fails stops nothing', inside('cat', '/tmp/started') === 'one  /tmp' && inside('cat', '/tmp/last') === 'last-one', inside('sh', '-c', 'cat /tmp/started /tmp/last'))
  ok('the log keeps their text to itself', ((s) => !/last-one|s3cret/.test(s.stdout + s.stderr) && /command 1 is not valid/.test(s.stdout + s.stderr) && /not install no-such/.test(s.stdout + s.stderr))(spawnSync('podman', ['logs', name], { encoding: 'utf8' })))
  const shown = types('pwd; echo t:$SUPERVISOR_TOKEN; echo $((6*7))x; ssh-keygen -q -t ed25519 -N "" -f ~/.ssh/id_test; git config --global user.name Somebody')
  ok('the shell runs in the configuration, with the token for ha', shown.includes('/homeassistant') && shown.includes('t:secret') && shown.includes('42x'), shown)
  const all = ['bash', 'curl', 'git', 'ha', 'htop', 'jq', 'less', 'mosquitto_sub', 'mtr', 'nano', 'ncdu', 'rsync', 'scp', 'sqlite3', 'ssh', 'tmux', 'tree', 'unzip', 'vim', 'wget', 'zip'], none = all.filter((t) => !inside('sh', '-c', `command -v ${t}`)); ok('every tool is there', !none.length, none)
  ok('and runs', /OpenSSH/.test(inside('ssh', '-V')) && /git version/.test(inside('git', '--version')) && /Usage:/.test(inside('ha', '--help')) && /^3\./.test(inside('sqlite3', '--version')))
  ok('no program for building was left in', !inside('sh', '-c', 'command -v g++ make python3'))
  const modes = inside('stat', '-c', '%a %n', '/data/.ssh', '/data/.ssh/id_test', '/data/.bash_history', '/run/supervisor.sh'); ok('what is secret is readable for root only', modes.split('\n').every((l) => /^[67]00 /.test(l)), modes)
  execFileSync('podman', ['stop', '-t', '10', name], { stdio: 'ignore' }); options.tmux = true; options.packages = []; options.init_commands = []
  await sleep(500); start(); ok('it starts again, now with tmux', await ready())
  ok('keys and settings are still there', /id_test/.test(inside('ls', '/root/.ssh')) && inside('git', 'config', '--global', 'user.name') === 'Somebody')
  ok('the shell is in tmux', types('echo "in:${TMUX:0:4}"').includes('in:/tmp'))
  // Two that both want the port: the second can't start.
  const fails = spawnSync('podman', ['run', '--rm', '--platform', `linux/${arch}`, '--network', `container:${name}`, '--tmpfs', '/homeassistant', '-e', `SUPERVISOR_API=http://127.0.0.1:${supervisor.address().port}`, '-e', 'SUPERVISOR_TOKEN=secret', image], { encoding: 'utf8', timeout: 90000 })
  ok('when the server fails, the app ends with a code that says so', fails.status > 0, [fails.status, fails.stderr.slice(-300)])
} catch (e) { bad++; console.log(e) }
spawnSync('podman', ['kill', name]); await sleep(300); spawnSync('podman', ['volume', 'rm', '-f', name]); supervisor.close()
console.log(bad ? `${bad} of ${count} failed` : `${count} checks, all right on ${arch}`); process.exit(bad ? 1 : 0)
