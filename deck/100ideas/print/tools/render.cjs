// node tools/render.cjs   (from deck/100ideas/print; needs Playwright, e.g. NODE_PATH=/opt/node-tools/node_modules)
// Writes out/: the booklet for a print shop (303×216 mm, 3 mm bleed) and for an A4 printer, the sticker sheet with cut
// lines, and every sticker as a 300 dpi PNG on a clear background.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const dir = path.resolve(__dirname, '..');
(async () => {
  const b = await chromium.launch();
  const open = async (url, opts) => {
    const p = await b.newPage(opts);
    await p.goto(`file://${dir}/${url}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(400);
    return p;
  };
  fs.mkdirSync(`${dir}/out/stickers-png`, { recursive: true });
  let p = await open('booklet.html', { viewport: { width: 1146, height: 817 }, deviceScaleFactor: 2 });
  await p.locator('.sheet').nth(0).screenshot({ path: `${dir}/out/buklet-snaruzhi.jpg`, quality: 90 });
  await p.locator('.sheet').nth(1).screenshot({ path: `${dir}/out/buklet-vnutri.jpg`, quality: 90 });
  await p.pdf({ path: `${dir}/out/Meldy-buklet-tipografiya-303x216.pdf`, preferCSSPageSize: true, printBackground: true });
  try { require('child_process').execFileSync('python3', [`${dir}/tools/boxes.py`, `${dir}/out/Meldy-buklet-tipografiya-303x216.pdf`]); }
  catch (e) { console.warn('TrimBox not set (python3 with pypdf is needed):', e.message); }
  p = await open('booklet.html?nobleed');
  await p.addStyleTag({ content: '@page { size: 297mm 210mm; margin: 0 }' });
  await p.pdf({ path: `${dir}/out/Meldy-buklet-A4.pdf`, width: '297mm', height: '210mm', printBackground: true });
  p = await open('stickers.html?guides', { viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
  await p.locator('.sheet').screenshot({ path: `${dir}/out/stikery-list.jpg`, quality: 90 });
  await p.pdf({ path: `${dir}/out/Meldy-stikery-list-A4.pdf`, preferCSSPageSize: true, printBackground: true });
  p = await open('stickers.html', { viewport: { width: 794, height: 1123 }, deviceScaleFactor: 3.125 });
  for (const el of await p.locator('.st').all()) {
    await el.screenshot({ path: `${dir}/out/stickers-png/${await el.getAttribute('data-name')}.png`, omitBackground: true });
  }
  await b.close();
})();
