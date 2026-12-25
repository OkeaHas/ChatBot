/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require('http');
const { parse } = require('url');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const root = __dirname;
const dev = false;
const hostname = '0.0.0.0';
const port = process.env.SERVER_PORT || process.env.PORT || 3000;

// Panel git deploy cuma menjalankan `node server.js`; jadi install & build
// dikerjakan sendiri di sini supaya hasil git pull / auto update langsung kepakai.
function ensureDependencies() {
  if (fs.existsSync(path.join(root, 'node_modules', 'next'))) return;
  console.log('> node_modules belum ada, menjalankan npm install...');
  execFileSync('npm', ['install', '--no-audit', '--no-fund'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function newestMtime(target) {
  const stat = fs.statSync(target);
  if (!stat.isDirectory()) return stat.mtimeMs;

  let newest = stat.mtimeMs;
  const stack = [target];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else newest = Math.max(newest, fs.statSync(full).mtimeMs);
    }
  }
  return newest;
}

function needsBuild() {
  const buildId = path.join(root, '.next', 'BUILD_ID');
  if (!fs.existsSync(buildId)) return true;
  const builtAt = fs.statSync(buildId).mtimeMs;

  const sources = ['app', 'components', 'lib', 'src', 'public', 'next.config.ts', 'package.json'];
  for (const name of sources) {
    const target = path.join(root, name);
    if (!fs.existsSync(target)) continue;
    if (newestMtime(target) > builtAt) return true;
  }
  return false;
}

ensureDependencies();

// Cloudflare Tunnel opsional: aktif kalau CF_TUNNEL_TOKEN diisi.
// Panel cuma menjalankan `node server.js`, jadi cloudflared diurus dari sini.
function cloudflaredUrl() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  if (process.platform === 'win32') {
    return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-${arch}.exe`;
  }
  return `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`;
}

async function ensureCloudflared(bin) {
  if (fs.existsSync(bin)) return;
  console.log('> cloudflared belum ada, mengunduh...');
  const res = await fetch(cloudflaredUrl());
  if (!res.ok) throw new Error(`unduh cloudflared gagal: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(bin, 0o755);
  console.log('> cloudflared siap:', bin);
}

function startTunnel() {
  const token = process.env.CF_TUNNEL_TOKEN;
  if (!token) return;

  const bin = path.join(
    root,
    'bin',
    process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared',
  );

  const launch = () => {
    const child = spawn(bin, ['tunnel', '--no-autoupdate', 'run'], {
      cwd: root,
      env: { ...process.env, TUNNEL_TOKEN: token },
      stdio: 'inherit',
    });
    child.on('error', (err) => {
      console.error(`> cloudflared gagal jalan: ${err.message}`);
      setTimeout(launch, 15000);
    });
    child.on('exit', (code, signal) => {
      console.warn(`> cloudflared berhenti (code=${code} signal=${signal}), restart 5 detik...`);
      setTimeout(launch, 5000);
    });
  };

  ensureCloudflared(bin)
    .then(launch)
    .catch((err) => {
      console.error(`> tunnel dilewati: ${err.message}`);
    });
}

startTunnel();

if (needsBuild()) {
  console.log('> Source lebih baru dari .next, menjalankan next build...');
  execFileSync(
    process.execPath,
    [path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build', root],
    { cwd: root, stdio: 'inherit' },
  );
}

const next = require('next');
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error('Error handling request:', req.url, err);
      res.statusCode = 500;
      res.end('Internal server error');
    }
  })
    .once('error', (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
});
