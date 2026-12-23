# «Полоса препятствий» — contract

A kind of movement round (`kind: "track"`, MOVE.md §9). The class runs up a track to coloured gates with letters behind
turning bars and rolling balls; the answer is the pen one stands in at zero. A bar or a ball throws a runner aside and
costs about a second: nobody goes out and nobody is thrown back. The phases, the write, the points, the ghosts and the
messages are those of MODE_STAND.md, in a battle those of MODE_MIXED.md.

Room: `backend/live_move_rounds.py` (`Course`, `course`, `ball_plan`, `strike`, `TrackRule`). Page: the same formulas in
`frontend/src/lib/live/move/course.ts`. Both are checked against `contracts/live/track_cases.json`, written by
`python backend/tests/test_live_track.py --write-cases`.

## 1. The course

The map (`world: "track"`) is 1200 wide and `800 + L` high; the class runs towards smaller y. It comes in the `map` event
when the round is announced, 395–725 bytes. Times below are ms after the opening: `serverNow() − state.opens`.

| `time_s` | 10 | 15 | 20 | 30 |
|---|---|---|---|---|
| L, gates to start line | 700 | 1100 | 1500 | 2000 |
| a clean run, `(L + 40) / 260` | 2.8 s | 4.4 s | 5.9 s | 7.8 s |
| bars / balls | 3 / 6 | 3 / 10 | 3 / 14 | 5 / 22 |

- **Gates** on the line y 600, n of them. Behind each is its pen, y 240–600: `zones[i]` is the pen of option i, 20
  units longer than the pen, so a foot over the line counts. Rails 12 wide part the pens.
- **Start:** 20 in a row, 56 apart, rows 60 apart, the first at `L + 660`; ghosts take the last places.
- **Bars:** two arms of 186 on a post of radius 26, at x 200, 600, 1000, 330 before the gates; at 30 s two more at x 400
  and 800, 1150 before them. `angle(t) = start + speed × t`, 1.1 rad/s, neighbours the opposite way. They hit until
  3 s before zero (`FOLD_MS`), then they rise.
- **Balls:** radius 78, two in every wave, a wave every 2.6 s from 0.6 s. A ball flies 0.7 s over the gates, lands
  `min(850, L − 250)` before them and rolls to the start at 180 units a second. Its lane is one of six, 200 apart. The
  last one lands 1.5 s before zero or earlier. All of it follows from `state.seed` (`ballPlan(course, seed)`), so no
  message is sent for a ball.

## 2. A hit

`strike(course, balls, x, y, t)`: within 26 of an arm's axis and 198 of its post, or within 84 of a ball's middle.

- The push is 150 units over 9 ticks (0.45 s). A bar pushes the way it turns, bent so that at least a quarter of the push
  goes towards the gates; a ball pushes aside, from the outer lanes inwards.
- The runner is held for 0.75 s from the hit (`F_FROZEN`) and cannot be hit again for 2 s (`F_CAUGHT`). There is no
  event: the screens play the flight when `F_CAUGHT` rises.
- Ghosts and phones that are not connected are never hit.

## 3. The round

| when | what |
|---|---|
| countdown | the map, everyone on the start line; the stick does nothing until `opens` |
| open | run; `flags` carry the pen, as zones of the arena |
| `closes + 250 ms` | the pen is the answer; its time is `max(0, arrival − the clean run)` |
| the result | everyone is held until `back_at = at + 3700`. Who stood in a wrong pen is put on the track at once, x ± 80, y 850–1250; the screens draw the flight there. Who had not arrived stays |
| `back_at` | everyone moves, on this track, until the next round |

- **Why the clean run is taken off.** On the arena one can stand on the answer before the round opens and gets the
  full early bonus; here nobody could. The order of the class stays as they came.
- **One who comes late** starts as near the gates as the time left allows (`TrackRule.spot`), so that a clean run ends
  1.5 s before zero.

## 4. Numbers

Scripted pupils (`backend/scripts/live_bots.py`: half run straight, some look out, some are clumsy, a quarter thinks
first), 200 rounds of 30 at each time, `python backend/tests/test_live_track.py --rounds 200`, 23.12:

| `time_s` | in the pen they chose at zero | hits a pupil |
|---|---|---|
| 10 | 98.1 % | 0.8 |
| 15 | 99.4 % | 1.0 |
| 20 | 99.6 % | 1.0 |
| 30 | 99.9 % | 1.7 |

No bar hits in the last 3 s and no push has a part away from the gates. A tick with 60 runners: p50 0.28 ms, p99 0.53 ms
of CPU.

## 5. Tests

`backend/tests/test_live_track.py`; a whole round over the socket in `test_live_stand_api.py`, one inside a battle in
`test_live_mixed_api.py`; `frontend/src/lib/live/move/course.test.ts`, which also checks that a bar or a ball drawn by
these formulas is where the room says it hit. A local game: `live_stand_local.py --local --kind track`; with
the projector, from `frontend/`: `KIND=track node scripts/stand-local.mjs open`.
