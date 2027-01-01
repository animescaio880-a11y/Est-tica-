// Servidor local + Chrome para testes: CDN e fontes são servidos a partir do node_modules.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
// Precisa do Playwright (npm i -D playwright). PLAYWRIGHT e CHROME apontam para outra instalação, se for o caso.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = path.join(ROOT, 'src');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const font = (family, pkg, file, weight) => {
  const data = readFileSync(path.join(ROOT, 'node_modules/@fontsource', pkg, 'files', `${pkg}-latin-${file}-normal.woff2`)).toString('base64');
  return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
};
const FONTS = [400, 600, 700].map((w) => font('Barlow Condensed', 'barlow-condensed', w, w)).join('') +
  [400, 500].map((w) => font('IBM Plex Mono', 'ibm-plex-mono', w, w)).join('');

export async function launch({ width = 800, height = 360, scale = 2, touch = true } = {}) {
  const server = http.createServer(async (req, res) => {
    const p = path.join(SITE, decodeURIComponent(req.url.split(/[?#]/)[0]).replace(/\/$/, '/index.html'));
    try { const body = await readFile(p); res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  await context.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace('/npm/three@0.170.0/', '');
    route.fulfill({ contentType: 'text/javascript', body: await readFile(path.join(ROOT, 'node_modules/three', rel)), headers: { 'access-control-allow-origin': '*' } });
  });
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: FONTS }));
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}\n${e.stack}`));
  const url = `http://localhost:${server.address().port}/#teste`;
  return { page, errors, url, context, close: async () => { await browser.close(); server.close(); } };
}
