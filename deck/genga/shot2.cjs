// открывает браузер с пустым холстом и загружает карандаш, героя и сцены
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
module.exports = async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => console.log(m.text()));
  await p.setContent('<canvas></canvas>');
  for (const f of ['p2.js', 'hair.js', 'head.js', 'marks.js', 'logo.js', 'cuts.js']) await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, f), 'utf8') });
  return { b, p };
};
