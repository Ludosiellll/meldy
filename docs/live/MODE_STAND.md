# Mode A «Встань на ответ» — contract

A question is on the projector's board and on every phone. Up to six answer zones А, Б, В, Г, Д, Е lie on the floor (since
20261031090000_live_wide_rounds.sql, 30.10: real tests have five and six options; before it four). Players run
their characters onto the zone they think is right. At zero the boss «Дедлайн» stomps and every tile except the right
zone drops: whoever is not on it falls and becomes a ghost. Ghosts keep running and answering; a ghost on the right zone
gets half the points and comes back to life when the floor returns.

This file is the contract between the room server (`backend/live_move_stand.py`, `live_move_modes.py`), the database
(`supabase/migrations/20261022090000_live_stand.sql`), the projector and the phone. It builds on `CONTRACT.md` (the live
game: states, tokens, RPCs, errors) and `MOVE.md` (the socket, snapshots, prediction). TypeScript:
`frontend/src/lib/live/move/protocol.ts` (`Stand*` types, `parseStand`, `STAND_ARENA`, `STAND_LETTERS`, `standPoints`,
`zoneOption`, `isGhost`), `sim.ts` `zoneIndexAt`, and `MoveClient` (`stand.hello/state/me`, `onStand`, `serverNow()`,
`holding()`). The arena and the worked points are shared in `contracts/live/stand_arena.json` (checked by pytest and
Vitest; the SQL is rehearsed against the Python mirror for every millisecond). Where this file and the code disagree,
fix one of them in the same commit.

## 1. Settings

`live_create(p_source, p_settings)` takes two more keys (CONTRACT §8):

| key | values | default | refusal |
|---|---|---|---|
| `mode` | `"boss"` («Битва с монстром», the existing value) · `"stand"` (this mode) | `"boss"` | `22023 mode` |
| `boss` | `"clock"` (our alarm-clock brute) · `"skeleton"` (the KayKit skeleton with an alarm clock) | `"clock"` | `22023 boss` |
| `time_s` | battle: 10 · 20 · 30 (default 20); **stand: 15 · 20 · 30 (default 15)** | | `22023 time_s` |

- The brief called the battle value `battle`; it is `boss` on the wire, in the live database and in ten client call
  sites already, so it stays `boss`. There is no `battle` value.
- `speed` works as in battle (off: everyone gets the early bonus in full). `who`, `chat_names` unchanged.
- In a stand game HostState `settings` has `"boss"` and PlayerState / HostState `boss` has `"kind": "clock" |
  "skeleton"` (a battle game's JSON is unchanged).
- In a stand game `live_answer` is refused with `ML004 stand`: answers come only from the room (§6).
- The setup's «Мини-игра с движением» → «Все вопросы» is this mode. Its other picks make a battle whose every 3rd, 5th
  or 10th question is a movement round (`stand_every`, docs/live/MODE_MIXED.md); a stand game takes `stand_every` 0
  only (`22023 stand_every`).
- No boss HP in a stand game: `boss.hp = hp_max = 0`, `phase` stays 0, no freezes or heals. Podium after the last
  question; `final.won` is always `false` (nobody beats the boss; places matter).

## 2. Phases: the live state machine, unchanged

The database stays the judge of the game's state (`CONTRACT.md` §1). The host screen drives it with `live_next` as in
battle. The room follows the database; it never moves the state itself, except by closing the open question (§6).

| DB state | room `phase` | what happens |
|---|---|---|
| `lobby` | `lobby` | players join (`live_join`), connect the socket, run around freely |
| `countdown` (3 s) | `countdown` | the question, its options and the live zones are shown; running allowed |
| `open` (`time_s`) | `open` | run to an answer; the last 3 s the alarm shakes (client side) |
| → closed by the room | `reveal` | the stomp, the floor drops, results; the floor returns after 3.4 s |
| `leaderboard` | `leaderboard` | top five |
| `podium` | `podium` | top five (the first three on the podium), class accuracy, own place |
| `ended` | `ended` | the room closes the sockets with 4410 one second later |

**How the room learns the state (the simplest robust way).** The room polls `live_host_state(p_game, p_host_token,
p_since_rev)` once a second with the host token it already holds (outside `lobby` and `open` the answer is the tiny
`unchanged`). The host screen sends `{"t":"cmd","op":"sync"}` on the socket right after every `live_next`, `live_kick`
and `live_end`; the room then polls at once. So a phase reaches the phones ~0.2–0.5 s after the click, and within ~1 s
when the poke is lost. Countdown → open needs no poll: the room switches at `opens` by its own clock. Polls and the
answer write are asyncio tasks off the tick; a slow or failed call never delays a tick. A room restart (release, Space
sleep) loses only the question in flight. A poll sent while the question was open can come back after the room's own
write and reveal: an `open` (or `countdown`) of the question the room already shows the result of is stale and ignored,
never a new round (the database never opens a question again; a mixed room the same).

## 3. The arena

The map comes in the `welcome` (`MOVE.md` §4, unchanged format). Units: 1600 × 900, the projector's 16:9.

```jsonc
{"w": 1600, "h": 900,
 "solids": [{"rect": [0, 0, 1600, 160]},        // the back wall under the question board
            {"rect": [0, 160, 20, 740]}, {"rect": [1580, 160, 20, 740]}, {"rect": [0, 880, 1600, 20]},
            {"circle": [800, 520, 80]}],         // the stage, where «Дедлайн» stands (solid)
 "zones": [{"id": "А", "rect": [80, 220, 420, 240]},  {"id": "Б", "rect": [1100, 220, 420, 240]},
           {"id": "В", "rect": [80, 580, 420, 240]},  {"id": "Г", "rect": [1100, 580, 420, 240]},
           {"id": "Д", "rect": [560, 220, 480, 180]}, {"id": "Е", "rect": [560, 640, 480, 180]}],
 "spawns": [[560, 520], [1040, 520], [300, 520], [1300, 520]],
 "npc_spawns": [[800, 520]]}
```

- **Zone index = option index.** Zone 0 (А) is option 0, zone 1 (Б) option 1, … in the shown order (CONTRACT §4).
  The ids are Cyrillic letters for display only: match zones by index, never by id (Latin «A» looks the same).
  A question with n options has the first n zones live; the others are closed (standing there is no answer).
- The floor that drops: tiles of 60 from (20, 160), 26 columns × 12 rows. Zone tiles: А columns 1–7 rows 1–4,
  Б 18–24 / 1–4, В 1–7 / 7–10, Г 18–24 / 7–10, Д 9–16 / 1–3, Е 9–16 / 8–10. At the stomp every tile outside the right zone drops (corridors too).
- The boss is not an entity (no snapshot entry): it stands on the stage and acts from the phase and the clock.
- Snapshot flags gain `F_GHOST = 1 << 5` (bits 5–7 belong to the mode; a mixed room uses bit 6 for the battle's ice,
  `F_ICE`, MODE_MIXED.md; «Снежки» uses bit 7 for the throw, MODE_SNOW.md).

## 4. Messages

Positions stay in the binary snapshots only. Mode messages are JSON text, `"t": "stand"`, sent on changes only: about
seven per question per socket, each under 2 KB. Times are **room ms**: the snapshot clock `t` (`MOVE.md` §4), which
`MoveClient.serverNow()` gives on the device. Entity ids are the snapshot ids.

### 4.1 `hello` — once after every `welcome` (a reconnect too)

```jsonc
{"t": "stand", "k": "hello", "v": 1, "boss": "clock", "q_count": 6, "time_s": 15, "speed": true,
 "stage": [800, 520, 80], "floor": {"x": 20, "y": 160, "tile": 60, "cols": 26, "rows": 12},
 "letters": ["А", "Б", "В", "Г", "Д", "Е"], "alarm_ms": 3000, "fall_ms": 900, "floor_ms": 3400,
 "kinds": ["stand", "track", "snow", "chase"]}       // the kinds this game can come to (MOVE.md §9)
```

`floor_ms` is the arena's hold. A round in another place holds longer, so a screen takes the moment of the return from
`res.back_at`, never from `res.at + floor_ms`.

### 4.2 `state` — the whole picture, after `hello` and on every change

```jsonc
{"t": "stand", "k": "state",
 "phase": "lobby" | "countdown" | "open" | "reveal" | "leaderboard" | "podium" | "ended",
 "qi": 2, "q_count": 6, "players": 24,                // qi: -1 in the lobby
 "q": {"text": "…", "options": ["…", "…", "…"]},      // countdown, open, reveal; else null
 "opens": 81250, "closes": 96250,                     // room ms of this question; null when q is null
 "floor": "up" | "down",                              // down from the stomp until res.back
 "res": null | {                                      // reveal only
   "qi": 2, "key": 1, "counts": [3, 17, 2],           // key: the right option = the zone that stays
   "stood": 15, "of": 24,                             // «Устояли 15 из 24»: alive players on the right zone / players
   "fastest": {"id": 12, "pts": 980, "ms": 1450} | null,  // the alive one who got onto the right zone first
   "fell": [3, 9, 31],                                // characters that fall at this stomp
   "back": [5, 7],                                    // characters that come back to life when the floor returns
   "at": 96620, "back_at": 100020,                    // room ms of the stomp and of the floor's return
   "pts": [[12, 980], [5, 380]] },                    // HOST ONLY: every point scorer
 "top": null | [{"id": 12 | null, "name": "Дима", "look": {…}, "pts": 2450, "move": 1}],  // leaderboard, podium (5)
 "acc": null | 69,                                    // podium: right answers in % of all asked
 "chase": false, "caught": 0,                         // the hunt (MODE_RUN.md)
 "kind": "stand"}                                     // the round's kind (MOVE.md §9); absent in the lobby
```

- A client animates by **transitions**: `open` → `reveal` plays the stomp and the fall of `res.fell`; `floor`
  `down` → `up` plays the return of `res.back`. A `state` received after a reconnect is drawn as it is now: no stomp
  when `res.at` is more than ~1 s in the past, no return when `back_at` has passed.
- `top[].id` is the character's entity id when it is in the room (null when its phone never connected). Phones get
  names only here (CONTRACT §5: top five); the projector has every name in its roster.
- `counts` are by zone over every answer (ghosts too). `stood` counts alive players only.

### 4.3 `me` — phones only, after `hello` and whenever their numbers change

```jsonc
{"t": "stand", "k": "me", "ghost": false, "pts": 2450, "streak": 2, "best": 3, "right": 4, "place": 4, "of": 24,
 "last": null | {"qi": 2, "choice": 1 | null, "ok": true, "pts": 620, "ms": 4210 | null,
                 "fell": false, "revived": false, "late": false}}
```

`choice` is the zone the player stood in at the moment (null: none). `late`: joined after the question opened, so it
did not count (§6). `place`/`of` are among players not kicked.

### 4.4 Client → server

- Host: `{"t": "cmd", "op": "sync"}` after every `live_next`, `live_kick`, `live_end`. Other host commands as in
  `MOVE.md`; `map` and `npc` are refused in a stand room (`{"t": "err", "code": "op"}`): the arena is the mode's.
- Phones send nothing new: only the joystick and presses (binary) and pings.

## 5. One question, step by step (room ms; T = `time_s` × 1000)

| when | what |
|---|---|
| host `live_next` | DB: `countdown`, `opens_at = now + 3 s`, `closes_at = opens_at + T` |
| +0.2…1 s | `state` countdown with `q`, `opens`, `closes` |
| `opens` | `state` open |
| `closes − 3000` | clients start the alarm (shake, ticking); nothing is sent |
| `closes` | phones stop moving: `MoveClient` sends a still stick from its own `closes` on; the boss jumps |
| `closes + 250` | the room reads every zone (commands sent before zero have arrived), freezes everyone, writes the answers (one call) |
| + the call (≈ 0.2–0.6 s) | `state` reveal with `res` (`floor: down`), `me` to each phone. Fallen: frozen for `fall_ms`, then they move as ghosts. Alive on the right zone and ghosts on it: frozen until `back_at` |
| `res.back_at` | `state` with `floor: up`; `F_GHOST` cleared for `res.back`; everyone moves |
| host `live_next` | `state` leaderboard with `top`; then the next countdown, … |
| after the last reveal | `live_next` → `state` podium with `top`, `acc`; `me` with the final numbers |

If the room cannot write (Supabase down, the room restarted): it retries with backoff until `closes_at + 7 s`. The
database itself closes an open stand question at `closes_at + 8 s` with no answers (everyone gives none).

## 6. Rules the server applies

- **Several right answers** (`20261102090000_live_kinds_teams.sql`): every right zone stays up, and a character on any
  of them is right (full points); `live_stand_close`'s answer and the room's `res` carry `keys`, the room's `q`
  carries `multi`, both only for such a question (`live_move_stand.keys_of`). «Встань на ответ» draws no text answer.
- **Which zone.** The character's centre at `closes + 250 ms`. A zone is a closed rectangle: a centre exactly on its
  edge is inside. Zones never touch (corridors 60–240 wide), so a border is only zone versus floor.
- **Elapsed** = the moment the character entered the zone it ended in (the tick its centre crossed in, after the last
  time it left) − `opens`, clamped to 0…T. In the zone before `opens` (or standing there from the last question):
  0 ms, the full early bonus.
- **Who answers:** connected players (`F_AWAY` clear) in a live zone. A disconnected phone gives no answer, wherever its
  character stands. A player who joined the game after `opens_at` (late joiner) gives no answer and loses nothing: if
  not on the right zone they fall with the others and come back with the floor (in `res.back`).
- **Ghosts.** An alive player with a wrong answer or none falls and becomes a ghost (`frozen` in `live_players`,
  `F_GHOST` in snapshots). A ghost moves like everyone (same speed, same walls). A ghost on the right zone gets half
  points (no streak bonus) and comes back to life when the floor returns; a ghost elsewhere stays a ghost.
- **Points** (alive and right): `early = speed ? max(0, 1 − elapsed / T) : 1`, `base = 500 + 500 × early`,
  `streak_after = streak + 1`, `mult = 1 + 0.1 × min(streak_after − 1, 4)`, `pts = 10 × round(base × mult / 10)`.
  Ghost and right: `pts = 10 × round(base / 2 / 10)`, streak becomes 0, revives + 1. Wrong or none: 0, streak 0.
  Rounding: `floor(x + 0.5)` on doubles (as `Math.round`). Range: alive 500…1400, ghost 250…500.

  | T | elapsed | streak before | who | early | base | mult | pts |
  |---|---|---|---|---|---|---|---|
  | 15 s | 3000 ms | 0 | alive | 0.8 | 900 | 1.0 | **900** |
  | 15 s | 6000 ms | 2 | alive | 0.6 | 800 | 1.2 | **960** |
  | 15 s | 4321 ms | 1 | alive | 0.711933… | 855.97 | 1.1 | 941.56 → **940** |
  | 15 s | 0 ms | 4 or more | alive | 1 | 1000 | 1.4 | **1400** |
  | 15 s | 15000 ms | 0 | alive | 0 | 500 | 1.0 | **500** |
  | 15 s | 7500 ms | any | ghost | 0.5 | 750 | — | 37.5 → **380** |
  | 15 s | 3000 ms | any | ghost | 0.8 | 900 | — | **450** |
  | any | any | 0 | alive, speed off | 1 | 1000 | 1.0 | **1000** |

- **Stored** as in battle so stats, review and the podium keep working: `live_answers` (`choice` = zone index,
  `elapsed_ms`, `correct`, `dmg` = points), `live_players` (`dmg` = total points, `streak`, `best`, `right_n`,
  `frozen` = ghost, `thaws` = revives: three in a game open the `horns`), `live_questions` (`counts`, `right_n`,
  `hits` = `[{player_id, dmg: pts, hp_after: 0}]`, `frozen_now` = fell, `thawed` = revived). Ranking, `top`, `final`,
  `live_review` and the wardrobe are the battle's (`dmg` means points in a stand game).
- **The write.** `public.live_stand_close(p_game uuid, p_host_token text, p_qi int, p_answers jsonb) → jsonb`:
  SECURITY DEFINER, `search_path = ''`, executable by anon and authenticated, authorised by the **host token** like
  `live_next` (the Space holds no service-role key: Codebase_Map, `supabase_rest.py`, `bot_bridge.py`; the room already
  holds the host token). `p_answers = [{"p": "<live_players.id>", "c": 0…n−1, "e": 0…T}]` (≤ 300, one per player).
  It locks the game, writes the answers, closes the question and returns
  `{"qi", "key", "counts", "right", "active", "again", "now", "rows": [{"p", "c", "ok", "pts", "ms", "fell",
  "revived", "ghost", "out", "total", "streak", "best", "right", "place"}]}` (every player not kicked). Called again
  for a closed question (a retry after a lost answer), it writes nothing and returns the same with `"again": true`.
  Refusals: `42501 host`, `P0002 game`, `22023 mode` (not a stand game), `22023 answers`, `ML004 bad_qi`,
  `ML004 early` (countdown, or more than 1 s before `closes_at`). The same call writes a mixed game's movement round
  (docs/live/MODE_MIXED.md §4.3: the battle's close, its own answer shape; `ML004 tap` on a button question).

## 7. The key never leaves before the close (CONTRACT §5)

The room learns the key only from `live_stand_close`'s answer, which exists only because that call closed the
question; `live_host_state` gives it only from `reveal` on. Before the stomp nothing on the wire tells the zones apart:
`q` has text and options only, zone ids are letters, no message or flag marks the right zone. `res` exists only in
`reveal`. The phone learns other players' choices only as `counts` after the close.

## 8. What each screen shows

Texts follow the plain-words rules (short, no exclamation marks, numbers first). Suggested lines, not final copy.

| phase | phone | projector |
|---|---|---|
| lobby | own character, stick; «Ждём начала» | PIN, QR, the crowd running; «Начать» |
| countdown | question and options with letters, its picture (a tap shows it large); «Бегите к ответу» | the board: question, its picture, options А–Е (their pictures); zones light up (closed ones dim); the picture large during 3-2-1 |
| open | big timer, own zone letter («Вы на Б»), the stick | the board, timer, live counts per zone (from snapshot flags) |
| last 3 s | timer shakes, short vibration each second | alarm shakes, the boss winds up |
| reveal | «Верно. +620» / «Мимо. Теперь вы призрак» / «Призрак на верном ответе. +380. Скоро вернётесь» / «Вы зашли позже. Этот вопрос не считаем»; streak «3 подряд» | the stomp, the floor drops, falls; «Устояли 15 из 24»; «Быстрее всех — Дима, +980» |
| floor up | «Вы снова в игре» for the revived | ghosts on the right zone come back |
| leaderboard | own place «4 место из 24», points | top five with moves |
| podium | own place, points, best streak; parts opened (one `live_state` call: `final.unlocked_now`) | top three on the podium, «Верных ответов 69 %» |

Ghosts are drawn translucent and floating on both screens; a character with `F_AWAY` is drawn faded.

**The projector as built** (`frontend/src/components/live/stand/`, opened by `/live/:id` when the game's settings say
`mode: "stand"`; the setup page `/live/new` has one game card whose picker «Мини-игра с движением» → «Все вопросы» makes
this game, with its boss and time, `MODE_MIXED.md` §8):

- Two sources. The database's HostState (PIN, roster for «Игроки» and kicks, settings, the teacher's moves) and the
  room's socket as host: positions, and the `state` messages that drive the board. The board follows the room's phase
  while the room is connected, else the database's. After every `live_next`, `live_kick` and `live_end` the screen
  sends `{"t":"cmd","op":"sync"}` (useHostGame's `onMoved`); a kick is also sent to the room (`kick`).
- The 3D arena is the welcome's map with the hello's `floor` and `stage` (KIT_3D.md): the boss stands on the stage in
  the middle; the frame and the stage's column are exactly the server's solids.
- Timeline of a question (`rounds/run/scene.ts`): the zones light (closed zones plain) at `countdown`; the boss jumps in
  time to land on its stage at `opens`, the zones' edges light up from the middle outwards and it points at the class; the
  timer counts `closes − serverNow()`; the live counts per zone come from the snapshot flags; at `closes − alarm_ms` the
  boss rings, the timer shakes, the floor trembles, the light goes down, the camera moves in by 8 %, whoever stands is on
  guard and looks at the boss, whoever is on no answer hops; at `closes` (room clock) the boss jumps; its blow drops the floor at once if the `reveal` is already
  here (usually: closes + 0.25 s + the call), else as soon as it comes. Each character in `res.fell` stays where it
  stood, totters for the last 0.3 s, hangs in the air a moment after its tile has gone, drops, and rises out of the pit
  as a ghost (about 1.8 s), then follows the room again. Those on the right zone turn to the class and hop (`cheers.ts`:
  each at its own pace, every third in its own way, the fastest twice as high under paper) until the floor is back; the
  camera steps 12 % towards the zone when there is one right one. `floor: up` raises the tiles and brings `res.back` back
  to life, out of the ghost with a hop in a puff of dust. A `reveal` older than 1 s
  is drawn as it is (the floor down, ghosts floating).
- Any frame rate (`stand/plan.ts`, `FloorShow` and `fallFrame`; the kit's clock is real time, KIT_3D §4): the floor is
  drawn down at least once between the stomp and its return. The room's `floor: up` waits for a frame that has shown
  the whole gap; a frame that would still come before it (the loop stopped meanwhile: a hidden tab) moves the drop to
  itself, and the next frame raises the floor; meanwhile those standing stay where they stood. Each fallen character
  is drawn in its fall at least once (a frame that would skip it shows it ~70 units down, its climb starts after).
  Checked at 2, 0.22 and 0.15 frames a second and with the loop stopped through the reveal (scratch probe, 21.10).
- A crowd on one spot is drawn apart (`stand/spread.ts`), for every kind of round: up to 22 units aside, never in another
  zone than the one the room counts a character in; those who run, fly or fall are where the room has them.
- The camera (`stand/camera.ts`): the whole arena from 44° above the floor, the lowest at which a question with six
  answers leaves its far signs clear of the pills (a battle's board is lower: a second row of answers there lowers the
  arena by about 4 % of the height, in one glide of the camera); every move from there is a share of the way to a point
  of the floor.
  A viewer who asks for less motion gets the still view, no hops, no somersaults, no tottering.
- A character is drawn from the room's first position of it (the model is made then): a mixed game's lobby sends no
  positions, and a character drawn before them stood in the arena's corner for the first second of a round.
- Per frame: positions straight into the scene in the kit's requestAnimationFrame; the timer's second, the zone counts
  and alive/ghosts are written into their elements only when they change; React renders on the room's `state` (about
  seven a question) and the database's polls.
- A local whole game: `python backend/scripts/live_stand_local.py --local --kind stand` (the real room, the database in
  memory, bots; `--auto --record` writes the whole game to a file) and `node frontend/scripts/stand-local.mjs open |
  shots | video | perf | replay` (README in the script).

The phone (`components/live/stand/phone`): during countdown, open and reveal the projector's game in 3D (the kit;
KIT_3D.md): the same arena, signs, heroes, boss, stomp and ghosts, seen at the projector's tilt, closer, the camera
following the own hero («Вы» and a white ring) with the arena's whole depth between the question card on top (the four
answers in the floor's layout) and the stick bottom left, a small map and «Вы на ответе Б» bottom right; the result
cards over the arena. On its side the phone has the card on the left and the arena in the rest of the screen.

- **One shell for every kind of round** (`scene3d.ts`, `sprites.ts`): the round's plug-in (`rounds/types.ts`, side
  `phone`) draws the world, says how the thumbs play it (the stick, or the stick and one round button) and where the
  camera stands. The worlds a game can come to are built in the lobby; the room's map puts one on, never on a second
  WebGL context.
- **The status line** is the only line of the screen, read aloud too: how to play until the first touch, the own
  answer, who caught the player, «Время вышло» from the zero to the blow.
- **The result waits for the own tile**: the card, its vibration, the ghost's look and the line come in the frame in
  which the player's own tile falls (`useBlow`), not when the room's message comes.
- **The own hero is always seen**: its ring and name are drawn over everybody, whoever stands before it is thinned
  out (`veil.ts`), and on a phone on its side it is kept between the card and the small map or the round button.

A weak phone draws the same 3D lighter (resolution, then 30 frames a second); a phone without
WebGL 2 plays the flat view, and any phone plays it while its 3D is still loading or being tried again (KIT_3D.md:
the 3D comes in between questions). A number question is played as four ranges (`20261102090200_live_ranges.sql`,
CONTRACT.md §4): the card says «Встаньте на промежуток с ответом», the reveal names the true value beside the right
range (`res.num`). The lobby, the leaderboard and the podium are pages with the 2D map
(the leaderboard after a round in another place has none: that place is seen only in its round's picture). Others carry no
name tag on a phone (§5 of CONTRACT.md: a phone is told no one else's name). The
database is read at the join, at the podium (`final.unlocked_now`) and when the room is gone, never while it works.
The hero picker shows the kit's pictures before the join when the link says `mode=stand` (else after the join, in the
lobby).

## 9. Smooth movement on a 150 ms phone (rules for both clients)

- **Own character: prediction.** Draw `frame().me` every animation frame; never wait for a snapshot. The predictor
  replays unacked commands after each snapshot and fades corrections over ~100 ms (a jump over 120 units is shown at
  once: a respawn).
- **Others: interpolation.** Draw `frame().others` (the past, between two snapshots). Use `delayMs: 150` on phones
  (mobile jitter) and the default 100 on the projector. Past the newest snapshot they glide ≤ 100 ms, then hold.
- **A lost or late snapshot** (a TCP retransmit stalls ~1 RTT, then a burst): do nothing special. Do not snap others to
  the newest one, do not speed up time; the buffer fills again.
- **Reconnect:** `MoveClient` reconnects with backoff and the server gives the same character back (`resumed: true`),
  then `hello`, `state`, `me`. Keep drawing the last picture; after 1 s without snapshots show «Связь пропала.
  Подключаемся». The phone never calls the database for the game's state while the socket works.
- **Timers** from `closes − client.serverNow()`, never from the device clock or from message arrival.
- **At zero** `MoveClient` holds the stick by itself (still commands from its `closes` until the next `state`); the
  UI lets the stick go.
- **Render loop:** `requestAnimationFrame` only, positions straight into the scene (no React state per frame); create
  meshes on `add`/`welcome`, not per frame. Phase changes come about seven times per question: rebuild the overlay
  then, not per frame.
- **Never send per frame:** the stick goes through `setJoystick` (batched at 15 Hz by the client).

## 10. Server budget

- Tick work with 40 players in a stand room: p99 ≤ 3 ms. Asserted on the tick's own CPU time by `test_live_stand.py`
  (40 players running in an open question, snapshots framed for 41 sockets: p50 0.32, p99 0.60 ms on 21.10). The wall
  time under a whole game of 40 bots over the socket (`test_live_stand_api.py`, `stats`): p50 0.3, p99 1.4–2.0 ms on a
  machine at load 14–17 on 4 cores; the end to end through PostgREST with 30 bots: p99 0.66 ms. Mode work per tick: one
  zone check per player during `countdown` and `open`, nothing otherwise.
- Every socket must ping (`MoveClient` does, every 2 s): the server drops one silent for 15 s, longer than a question.
- No JSON per tick. Per question per socket: ~7 messages (countdown, open, reveal, floor up, leaderboard, `me` × 1–2).
- Database: one `live_host_state` a second per room (mostly `unchanged`), one `live_stand_close` per question.

## 11. Release order

1. Apply `20261022090000_live_stand.sql` (after `20261021090000_live_game.sql`), then run `supabase/tests/live_stand.sql`
   and `supabase/tests/live_game.sql`. Until then `live_create` refuses `mode: "stand"` (`22023 mode`), so nothing
   half-works. Rollback: `supabase/rollback/20261022090000_live_stand_down.sql` (drops stand games only).
2. Release the Space (the room). A stand game whose room is not there closes each question by time (`closes_at + 8 s`,
   no answers).
3. The projector and the phone screens.

## 12. The other kinds of round

A question of a full game can also be «Убеги от Дедлайна» (MODE_RUN.md: the same arena, the boss hunts), «Полоса
препятствий» (MODE_TRACK.md) or «Снежки» (MODE_SNOW.md): `settings.round_kind`, MOVE.md §9. The phases, the write, the
points, the ghosts and the messages of this file are the same for all four. On the arena of a full game the class goes on
from where it stands; a round in another place, and the first one back on the arena, begins from a line-up.
