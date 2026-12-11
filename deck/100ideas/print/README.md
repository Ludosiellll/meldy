# Booklet and stickers for «100 идей для Беларуси»

- `booklet.html`: an A4 tri-fold, two sheets (outside: flap 97 mm, back 100 mm, cover 100 mm; inside: three panels).
  `?nobleed` drops the 3 mm bleed for an office printer.
- `stickers.html`: an A4 sheet of 25 stickers; `?guides` draws the cut lines.
- `tools/render.cjs` writes `out/`: the PDFs, previews and every sticker as a 300 dpi PNG
  (`NODE_PATH=/opt/node-tools/node_modules node tools/render.cjs`).
- The 3D pictures are stills of the game's own models (the bosses «Дедлайн» and the KayKit heroes, CC0, see
  `frontend/public/game/LICENSES.md`). To shoot new ones: copy `tools/printshots.ts` to
  `frontend/src/lib/live/three/dev/` and `tools/print-shots.html` to `frontend/scripts/`, run
  `node tools/shoot.mjs tools/specs-F.json 2400` (size, then optional width, height and output folder), delete both copies.
  The game band inside is a frame on the game's own arena: `OPAQUE=1 node tools/shoot.mjs tools/specs-A.json 600 3580 1016 .`
  writes `A-chase.png`; save it as `A-chase.jpg`.
  The outside sheet is one frame of the same arena across all three panels:
  `OPAQUE=1 node tools/shoot.mjs tools/specs-O.json 600 3580 2552 .` writes `O-pan.png`; save it as `O-arena.jpg`.
  Keep faces off the folds (97 and 197 mm from the left of the trimmed sheet).
- The QR code leads to `/try` on the live site.
