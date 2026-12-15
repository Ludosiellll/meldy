// Пример журнала: issue1.html -> out/Meldy-zhurnal-vypusk-1.pdf и картинки страниц и разворотов.
// node render.cjs   (playwright уже стоит в контейнере)
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
(async () => {
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 2, viewport: { width: 900, height: 1200 } });
  await p.goto('file://' + path.join(__dirname, 'issue1.html'));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => [...document.images].every(i => i.complete)); await p.waitForTimeout(800);
  const pages = await p.$$('.page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(out, `p${i + 1}.png`) });
  await p.pdf({ path: path.join(out, 'Meldy-zhurnal-vypusk-1.pdf'), width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true });
  const over = await p.evaluate(() => [...document.querySelectorAll('.page *')].filter(e => {
    const pg = e.closest('.page').getBoundingClientRect(), r = e.getBoundingClientRect();
    return e.children.length === 0 && e.textContent.trim() && (r.bottom > pg.bottom - 1 || r.right > pg.right + 1 || e.scrollWidth > e.clientWidth + 1);
  }).map(e => e.textContent.trim().slice(0, 40)));
  console.log('pages', pages.length, 'overflow', JSON.stringify(over));
  await b.close();
})();
