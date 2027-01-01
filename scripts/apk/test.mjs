// Roda o conteúdo que vai dentro do APK como o WebView rodaria: só o endereço interno, sem internet.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');

const BUILD = fileURLToPath(new URL('../../build', import.meta.url));
const WWW = `${BUILD}/work/assets/www`;
const HOST = 'https://appassets.androidplatform.net';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 820, height: 369 }, hasTouch: true, isMobile: true });
const outside = [], missing = [], errors = [];
await context.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== HOST) { outside.push(url.href); return route.abort(); }
  try { await route.fulfill({ contentType: TYPES[path.extname(url.pathname)] || 'application/octet-stream', body: await readFile(path.join(WWW, url.pathname)) }); }
  catch { missing.push(url.pathname); await route.fulfill({ status: 404, body: '' }); }
});
const page = await context.newPage();
page.setDefaultTimeout(240000);
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok    ' : 'FALHOU', name); if (!ok) failed++; };

await page.goto(`${HOST}/index.html#teste`);
await page.waitForFunction(() => window.__game && document.getElementById('title').classList.contains('on'), null, { timeout: 240000 });
const on = (id) => page.evaluate((id) => document.getElementById(id).classList.contains('on'), id);
const back = () => page.evaluate(() => window.__appBack());
check('abre no menu', await on('title'));
check('fontes do jogo vêm de dentro do app', await page.evaluate(async () => (await document.fonts.load('600 16px "Barlow Condensed"')).length > 0));
check('botão de tela cheia escondido', !(await page.locator('#b-full').isVisible()));
check('voltar no menu inicial sai do app', (await back()) === false);
await page.click('#b-new');
await page.evaluate(() => window.__game.step(1));
check('novo jogo começa', !(await on('title')));
check('voltar fecha a transmissão de abertura', (await back()) === true && !(await on('radio')));
check('voltar durante o jogo pausa', (await back()) === true && await on('pause'));
check('voltar de novo retoma', (await back()) === true && !(await on('pause')));
await page.evaluate(() => { const g = window.__game; g.teleport(40, 300, 1); g.step(2); });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${BUILD}/teste.png`, timeout: 240000 });
await page.evaluate(() => document.querySelector('#hud [data-open="pause"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await page.reload();
await page.waitForFunction(() => window.__game && document.getElementById('title').classList.contains('on'), null, { timeout: 240000 });
check('o progresso continua depois de fechar e abrir', await page.locator('#b-continue').isVisible());
check('nenhum pedido para fora do app', outside.length === 0);
check('nenhum arquivo faltando', missing.filter((m) => !m.endsWith('favicon.ico')).length === 0);
const bad = errors.filter((e) => !/GPU stall|KHR_parallel/.test(e));
check('sem erros no console', bad.length === 0);
if (bad.length || outside.length || missing.length) console.log(JSON.stringify({ bad: bad.slice(0, 5), outside: outside.slice(0, 5), missing }));
await browser.close();
process.exit(failed ? 1 : 0);
