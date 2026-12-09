#!/usr/bin/env node
/**
 * Capture desktop (1600x1000) and mobile (800x1000) preview screenshots
 * of index.html into shots/world.jpg and shots/world-mobile.jpg using headless Chrome CDP.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ndjson': 'application/x-ndjson; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  throw new Error('No headless Chrome/Chromium binary found (set CHROME_BIN).');
}

function startStaticServer(rootDir) {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const full = resolve(rootDir, rel);
      if (!full.startsWith(rootDir)) {
        res.writeHead(403, { Connection: 'close' });
        res.end('Forbidden');
        return;
      }
      if (!existsSync(full)) {
        res.writeHead(404, { Connection: 'close' });
        res.end('Not Found');
        return;
      }
      const ext = extname(full).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        Connection: 'close',
      });
      res.end(readFileSync(full));
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({ server, port: addr.port });
    });
  });
}

function pngToJpg(pngPath, jpgPath, width, height) {
  try {
    execFileSync('sips', [
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', '90',
      '--resampleHeightWidth', String(height), String(width),
      pngPath, '--out', jpgPath,
    ], { stdio: 'ignore', timeout: 15000 });
    return;
  } catch {}
  execFileSync('python3', [
    '-c',
    'from PIL import Image, ImageOps; import sys; im = Image.open(sys.argv[1]).convert("RGB"); im = ImageOps.fit(im, (int(sys.argv[3]), int(sys.argv[4]))); im.save(sys.argv[2], "JPEG", quality=90)',
    pngPath, jpgPath, String(width), String(height),
  ], { timeout: 15000 });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
  }
  async open() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function captureCdp(cdp, { url, pngPath, width, height, scale, mobile }) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile,
  });
  await cdp.send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 600));
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(pngPath, Buffer.from(data, 'base64'));
}

async function main() {
  const indexPath = join(ROOT, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error('index.html missing; run npm run build first.');
  }
  const chrome = findChrome();
  const shotsDir = join(ROOT, 'shots');
  mkdirSync(shotsDir, { recursive: true });

  const { server, port } = await startStaticServer(ROOT);
  const profileDir = mkdtempSync(join(tmpdir(), 'ta-shots-'));
  const chromeProc = spawn(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const desktopPng = join(shotsDir, '.tmp-desktop.png');
  const mobilePng = join(shotsDir, '.tmp-mobile.png');

  try {
    const wsBase = await new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('Chrome DevTools timeout')), 10000);
      const onData = (buf) => {
        const m = String(buf).match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          res(m[1]);
        }
      };
      chromeProc.stderr.on('data', onData);
      chromeProc.stdout.on('data', onData);
    });
    const listUrl = wsBase.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '/json/list');
    const targets = await (await fetch(listUrl)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');

    const url = `http://127.0.0.1:${port}/index.html?demo=1`;
    await captureCdp(cdp, { url, pngPath: desktopPng, width: 1600, height: 1000, scale: 1, mobile: false });
    pngToJpg(desktopPng, join(shotsDir, 'world.jpg'), 1600, 1000);

    await captureCdp(cdp, { url, pngPath: mobilePng, width: 400, height: 500, scale: 2, mobile: true });
    pngToJpg(mobilePng, join(shotsDir, 'world-mobile.jpg'), 800, 1000);
    cdp.close();

    console.log('SHOTS GENERATED: shots/world.jpg (1600x1000), shots/world-mobile.jpg (800x1000)');
  } finally {
    if (existsSync(desktopPng)) unlinkSync(desktopPng);
    if (existsSync(mobilePng)) unlinkSync(mobilePng);
    chromeProc.kill('SIGTERM');
    await new Promise((r) => chromeProc.once('exit', r));
    server.closeAllConnections?.();
    server.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

await main();
