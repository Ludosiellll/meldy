# Licences of the 3D game files

Checked on the authors' own pages and in the licence file of each download: the characters on 2026-10-21, the props of
the obstacle track and the snow yard on 2026-12-23. Nothing here needs payment. CC0 needs no credit; we credit the
authors anyway.

| What we ship | Author | Licence | Source | Files here |
|---|---|---|---|---|
| KayKit Character Pack: Adventurers 1.0 — Knight, Mage, Barbarian, Rogue, Rogue_Hooded and their clips | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/kaykit-adventurers ; files from https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | `kaykit-knight-*`, `kaykit-mage-*`, `kaykit-barbarian-*`, `kaykit-rogue-*`, `kaykit-hooded-*`, `kaykit-anims-*` |
| KayKit Character Pack: Skeletons 1.0 — Skeleton_Warrior and its clips | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/kaykit-skeletons ; files from https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 | `kaykit-skeleton-*` |
| KayKit Platformer Pack 1.0 (free) — arch, wide arch, ball, padded railing, flag, barrier | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/kaykit-platformer ; files from the mirror https://github.com/sassani134/KayKit-Platformer-Pack-Godot-Ready | `props-track-*`; the barrier in `props-snow-*` |
| KayKit Mini-Game Variety Pack 1.2 — double swiper | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/kay-kit-mini-game-variety-pack ; files from the mirror https://github.com/fernandorff/warlock | `props-track-*` |
| KayKit Forest Nature Pack 1.0 (free) — three trees, a rock, a bush | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/kaykit-forest ; files from the same mirror | `props-track-*` |
| KayKit Holiday Bits 1.0 (free) — tender, engine, rails, snowball, two snowmen, lamp | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | https://kaylousberg.itch.io/holiday-bits ; files from the same mirror, see below | `props-snow-*` |
| Kenney Holiday Kit 2.0 — two snowy firs, snow pile, snow bunker | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/holiday-kit ; files from the author's own upload, https://opengameart.org/content/holiday-kit | `props-snow-*` |
| three.js 0.160.1 (in the game's script, not in this folder) | three.js authors | MIT | https://github.com/mrdoob/three.js (npm `three`) | — |

What we changed. Characters (`frontend/scripts/game_assets.py`): weapons and unused clips removed, the bodies simplified
to fewer than half of their triangles and to two bones a vertex, an outline mesh made from each, everything stored
smaller; the clothes are recoloured in the player's colour at run time. Props (`frontend/scripts/game_props.py`): scaled
and turned, some simplified, the wagon stretched to two lengths, the colours in use gathered in one small picture for
each place, the part that takes the answer's colour made white, the lamp's light painted on. Both scripts simplify with
meshoptimizer (MIT, https://github.com/zeux/meshoptimizer), a tool we run by hand: none of it is shipped.

Our own work, no third-party licence: the accessories (cap, beanie, headphones, flower, antenna, bow, crown,
mortarboard, horns, party hat, propeller cap, top hat), the alarm clock on the skeleton's chest, the boss
«Будильник-громила», the arena, the name tags, the heap of snow over a pupil and the slab of snow in the wagons (`heap`,
`load` and `load-short` in `props-snow-*`; the lumps on the slab are Kenney's), and the pictures in `thumbs/` (rendered
from the files above).

## Licence lines, quoted

- KayKit Adventurers, itch.io page: "Free for personal and commercial use, no attribution required. (CC0 Licensed)".
  The page also asks: "please don't resell unmodified copies or claim them as your own." LICENSE.txt in the
  repository: "License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ This content is
  free to use in personal, educational and commercial projects."
- KayKit Skeletons, LICENSE.txt: "License: (Creative Commons Zero, CC0) ... This content is free to use in personal,
  educational and commercial projects." The itch.io page says "Creative Commons Zero v1.0 Universal".
- KayKit Platformer Pack, LICENSE.txt: "KayKit : Platformer Pack (1.0) ... License: (Creative Commons Zero, CC0)
  http://creativecommons.org/publicdomain/zero/1.0/ This content is free to use in personal, educational and commercial
  projects." itch.io page: "Free for personal and commercial use, no attribution required. (CC0 Licensed)".
- KayKit Mini-Game Variety Pack, LICENSE.txt: "KayKit : Mini-Game Variety Pack (1.2) ... License: (Creative Commons Zero,
  CC0) ... This content is free to use in personal, educational and commercial projects." itch.io page: "Free for
  personal and commercial use, no attribution required. (CC0)".
- KayKit Forest Nature Pack, LICENSE.txt: "KayKit : Forest Nature Pack (1.0) ... License: (Creative Commons Zero, CC0) ...
  This content is free to use in personal, educational and commercial projects." itch.io page: "Free for personal and
  commercial use, no attribution required. (CC0 Licensed)".
- KayKit Holiday Bits: the author's archive has no licence file. itch.io page: "Free for personal and commercial use, no
  attribution required. (CC0 Licensed)" and "Asset license: Creative Commons Zero v1.0 Universal". We could not download
  from itch.io itself, so the files are a third party's copy. To be sure of them, download the free archive from the
  author's page and run `game_props.py` on it: the files keep their names unless the models differ.
- Kenney Holiday Kit, License.txt: "Holiday Kit (2.0) Created/distributed by Kenney (www.kenney.nl) ... License: (Creative
  Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/ You can use this content for personal, educational,
  and commercial purposes."
