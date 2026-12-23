# «Снежки» — contract

A kind of movement round (`kind: "snow"`, MOVE.md §9). The class stands behind a snow wall; a small train goes to and
fro on the rails with a letter on each wagon. The button on the phone shows the letter of the wagon opposite, and a
snowball always reaches it: the skill is to go with the train, not to aim. The last throw is the answer. The boss throws
big snowballs back; who stays in a red ring is under the snow for 1.2 s and has to throw again. The phases, the write,
the points, the ghosts and the messages are those of MODE_STAND.md, in a battle those of MODE_MIXED.md.

Room: `backend/live_move_rounds.py` (`wagon_x`, `aim`, `reaches`, `volleys`, `lob_spots`, `SnowRule`). Page: the train's
formulas in `frontend/src/lib/live/move/train.ts`. Both are checked against `contracts/live/train_cases.json`, written by
`python backend/tests/test_live_snow.py --write-cases`.

## 1. The yard and the train

The map (`world: "snow"`) is 1600 × 900 with one solid wall over everything above y 512; the class has x 40–1560, y
530–860. There are no zones. The rails and the boss lie beyond the wall and are drawn only. Times are ms after the
opening: `serverNow() − state.opens`.

- Wagon i of n: `x = 800 + A · sin(2π t / 7000) + (i − (n − 1) / 2) · gap`, `gap = min(300, 1200 / n)`, A 150 for 2–3
  options and 75 for 4–6. It moves at most 135 units a second, half a runner's speed.
- **The letter on the button** is `aim(x, n, t)`: the wagon nearest to the character 0.9 s later, when the ball lands.

## 2. A throw

The phone sends the option in a command's buttons (`client.press(option + 1)`, MOVE.md §3): one tap, one command.

- It counts when it reached the room in `opens ≤ t < closes + 250 ms` (the network's share, as for a step into a zone);
  one after zero is timed at zero. A ball still in the air at zero counts.
- It is dropped when the player is under the snow, or threw less than 0.85 s ago (the button waits 1.0 s; the network
  can bring two taps closer together), or is farther from that wagon than from the nearest one by more than half a gap.
  A dropped press costs nothing.
- The answer is `(option, the moment the press reached the room)`. The last throw counts; a second one into the same
  wagon keeps the first time.
- On the wire: `F_THROW` (bit 7) for 6 ticks and the wagon as the character's zone (bits 8–15) until the next answer.
  There is no event: every screen draws the ball from the flag, the zone and the train's formula.

## 3. A volley

Every 2 s from 2.5 s on; the last lands 3.5 s before zero or earlier: 2, 4, 7, 12 volleys in 10, 15, 20, 30 s. A volley
has `players / 8` balls, 2 to 6: two of three fall where most pupils stand, one on a pupil at random, 220 apart while
there is room. One event to everybody at the moment of the throw, 80–119 bytes:

```jsonc
{"t": "ev", "k": "lob", "at": 31240, "land": 32640, "s": [[812, 640], [402, 711], [1203, 688]]}   // room ms; middles of the rings
```

Who is connected, no ghost, and within 110 of a middle when it lands (`LOB_R`) is **buried**: held for 1.2 s
(`F_FROZEN`), safe from the next one for 2 s after that (`F_CAUGHT` for the whole 3.2 s). The answer is lost: the zone
becomes 0. **The next throw into the same wagon brings it back with its first time**, to the millisecond; one into
another wagon counts from its own moment. `BURY_CLEARS = False` in the rule leaves the answer alone.

The boss does not aim at ghosts, nor at those under the snow. With nobody else in the yard (a whole class of ghosts) a
volley is left out and no event comes, so a screen must not wait for one.

## 4. The round

| when | what |
|---|---|
| countdown | the yard, three rows over its whole width; running is allowed, throwing is not |
| open | run and throw |
| `closes + 250 ms` | the last throw is the answer |
| the result | nobody is moved; everyone is held until `back_at = at + 3700`. The zones stay, so the wagons keep their load |

One who comes in the middle of a round gets the freest place. A reconnect keeps its place and its answer.

## 5. Numbers

Scripted pupils (`backend/scripts/live_bots.py`; 15 % never look at the rings), 200 rounds of 24 at each time,
`python backend/tests/test_live_snow.py --rounds 200`, 23.12:

| `time_s` | no answer at zero | burials a pupil |
|---|---|---|
| 10 | 0.33 % | 0.09 |
| 15 | 0.08 % | 0.21 |
| 20 | 0.17 % | 0.39 |
| 30 | 0.27 % | 0.70 |

Nobody is buried in the last 3.5 s. A tick with 60 throwers: p50 0.10 ms, p99 0.82 ms of CPU.

## 6. The picture

`frontend/src/components/live/stand/rounds/snow/`, the same scene on the projector and on a phone; the world is
`lib/live/three/worlds/snow.ts`, its places are `yardPlan.ts`. Where the train is comes from `train.ts` alone.

| when | what is seen |
|---|---|
| countdown | the projector stands at the rails while the train comes in from the right; it stops 1.25 s before the opening and the camera goes back over the class. With less time left the train stands there at once |
| a throw | the ball goes from the hip over the head and leaves the hand 0.17 s after the press, the legs run on. It lands 0.9 s after the press; the snow in a wagon is its share of the class |
| a volley | the ring is there in the frame of the event and is full at `land`; the balls come from the boss's own heap |
| under the snow | a heap up to the neck until the room lets go |
| nobody to throw at | no event comes: he walks, jeers and threatens on his own |
| last 3 s | he threatens; at zero the wheels lock. Nothing tells the right wagon before the blow less 0.35 s |
| the blow (`closes + 0.75 s` or later) | the right wagon fires a ball for each right answer, the others tip their snow over those who missed. Half the class or more right: he becomes a snowman, and bursts out of it 1.6 s later (in a defeat he stays one). Fewer: he shakes the snow off and roars. Nobody: he laughs |
| `back_at` | the heaps let go; ghosts come out of the snow |

A press is drawn at once on the phone that made it (`RoundScene.press`). Without 3D: `flat.ts`, the yard from above.

Weight on the projector with 40 players (1600 × 900, outlines on, 23.12): 199,700 triangles in the round, 205,710 at most
with 24 right, 207,558 with nobody right and all 40 under the snow; 45 draw calls, 58 as the ghosts come out. The budget
is 210,000 and 100.

## 7. Tests

`backend/tests/test_live_snow.py` (presses at zero, two in one tick, the cooldown, the burial and the time that comes
back); a whole round over the socket in `test_live_stand_api.py`, one inside a battle in `test_live_mixed_api.py`;
`frontend/src/lib/live/move/train.test.ts`, `client.test.ts` (a tap that arrives once); the picture:
`frontend/src/components/live/stand/rounds/snow/*.test.ts`. A local game:
`live_stand_local.py --local --kind snow`; with the projector, from `frontend/`:
`KIND=snow node scripts/stand-local.mjs open`.
