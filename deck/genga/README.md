# Карандашный фильм в стиле genga

50 рисунков, 305 кадров, 24 к/с, 12,7 с, без звука. Всё рисуется кодом на canvas, без генераторов картинок. На сайте не стоит: ждёт решения владельца.

- `p2.js` — карандаш: нажим, обводка, растёртый цвет, зерно бумаги, перфорация.
- `hair.js`, `head.js` — прядь по оси и голова героя (рот, веки, наклон, ветер).
- `marks.js` — буквы от руки и пометки аниматора. `logo.js` — контуры слова Meldy из шрифта Onest.
- `cuts.js` — семь сцен и лист хронометража `X`: [сцена, рисунок, сколько кадров держать].

Собрать (нужны playwright и ffmpeg):

    export NODE_PATH=$(npm root -g)
    for i in 0 1 2; do node draw.cjs out 1 $i 3 & done; wait
    python3 film.py out
    ffmpeg -f concat -safe 0 -i out/list.txt -vf "fps=24,scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 27 -tune animation -movflags +faststart -an meldy-genga-1280.mp4

Только часть сцен: `node draw.cjs out 1 0 1 6.4,7` — рисунок 4 (счёт с нуля) сцены 6 и вся сцена 7.
