# Ролик в стиле genga

554 рисунка, 24 к/с, 23 с, без звука. Всё рисуется кодом на canvas, без генераторов картинок. Стоит на главной с выпуска 61.2 (22.12).

Манера: чистая линия с нажимом, без карандашной фактуры и раскраски. Синяя линия отмечает границу тени, тень штрихуется бледно-голубым, блики на волосах красные. Кадр лежит на бланке аниматора с номером рисунка.

- `pen.js` — линия: нажим меняет толщину и темноту, рука слегка дрожит, концы заходят дальше угла. Здесь же штриховка.
- `fig.js` — герой в профиль: таблицы бега, складки одежды, кеды, кисти, голова.
- `low.js` — бег с нижней точки: суставы в пространстве, контур на плоскости.
- `close.js` — крупный план головы.
- `props.js` — листы, надписи от руки, точка, пыль, бланк.
- `cuts.js` — сцены и список `CUTS`: [сцена, длительность, с какой секунды].
- `logo.js`, `logo2.js` — контуры слова Meldy из шрифта Onest.

Собрать (нужны playwright и ffmpeg), около минуты:

    export NODE_PATH=$(npm root -g)
    for i in 0 1 2 3; do node draw.cjs out $i 4 & done; wait
    ffmpeg -framerate 24 -i out/f%04d.png -vf "scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libx264 -profile:v high -level 4.1 -crf 31 -preset slower -refs 5 -bf 5 -tune animation -g 96 -movflags +faststart -an meldy-genga-1280.mp4

Для телефона то же с `scale=960:-2`, `-level 4.0`, `-crf 33`. На сайт ролик кладёт `frontend/scripts/footage-parts.mjs` (имена `landing-film-wide` и `landing-film-phone`, обложка `out/f0000.png`), определения живут в `frontend/src/lib/footage.ts`. Последний рисунок `out/f0553.png` лежит там же как `landing-film-end-<хеш>-poster.webp`.

Только отдельные кадры: `node draw.cjs out 0 1 2:8,17` — сцена 2, кадры 8 и 17.
