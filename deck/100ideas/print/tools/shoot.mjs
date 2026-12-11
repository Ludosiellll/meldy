import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
const require = createRequire('/home/user/meldy/frontend/');
const root = '/home/user/meldy/frontend';
const out = process.argv[6] ?? '.';
const specs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const size = Number(process.argv[3] ?? 1000);
const wh = process.argv[4] ? `&w=${process.argv[4]}&h=${process.argv[5]}` : '';
const { createServer } = await import(root + '/node_modules/vite/dist/node/index.js');
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { host: '127.0.0.1', port: 0 }, optimizeDeps: { entries: ['scripts/print-shots.html'] } });
await server.listen();
const port = server.httpServer.address().port;
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${port}/scripts/print-shots.html?size=${size}${wh}${process.env.OPAQUE ? '&opaque' : ''}`);
  await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__error);
  if (err) throw new Error(err);
  for (const [name, spec] of Object.entries(specs)) {
    const url = await page.evaluate((s) => window.__shot(s), spec);
    writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log('ok', name);
  }
} finally { await browser.close(); await server.close(); }
