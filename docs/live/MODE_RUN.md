# Mode B «Убеги от Дедлайна» — contract

The owner, 21.10: «бегаешь, или убегаешь от монстра, в это время отвечаешь на вопросы». Mode A («Встань на ответ»,
MODE_STAND.md) is a movement round where the class runs to the right zone before «Дедлайн» stomps. Mode B is the same
round with the boss loose: it jumps off its stage and hunts the class while the question runs. The answer is still the
zone a character stands in at zero; the database, its write (`live_stand_close`) and the points do not change.

## 1. Which rounds

One of the four kinds of a movement round (`kind: "chase"`, MOVE.md §9): the last of the four in «Все по очереди», every
round when the teacher chose it, and every second one for screens that know the arena only. The room's `state` also says
`chase: true` (false in any other round) and `caught`: the catches of this round so far.

## 2. The hunt (`backend/live_move_rounds.py`, `ChaseRule`)

- At `opens` the hunters come down in front of the stage (800, 630), 160 units apart: one, a second past 12 connected
  players, a third past 24 (`hunters_for`). They are the room's NPC entities (kind 1 in snapshots, `[id, 1, null,
  "hunter", null]` in the roster), speed 215 (a player runs 260: escapable, not by standing still).
- **They warn first.** For 1.2 s (`HUNT_GRACE_MS`) they stand and catch nobody: before, a pupil who began beside the
  stage was caught in the first tick.
- **Whom they chase** (`can_chase`, `prey_score`): a character that is connected, not a ghost, not held and not just
  caught; the nearest one, but one that another hunter is after counts as 300 units farther, and one caught in the
  last 6 s is taken only when there is nobody else. Hunters keep 160 units apart: of two too close, the one farther
  from its prey gives way. One that stayed within 200 units for 3 s is sent after the farthest character.
- **A catch** (`on_catch`, `throw_path`): the character is thrown away from the hunter, at least 180 units and on until it
  is off every zone (700 at most; no wall or the stage is crossed; a wall turns it towards the stage). It flies 8 to 13
  ticks, at most 55 units in each: less than the 120 between two snapshots a phone would show as a jump. It is held for
  1.5 s and safe for 2 s from the catch; the hunter rests 1 s. Event `{"t": "ev", "k": "caught", "id": <player>, "by":
  <hunter>}`, sent to every screen.
- The `state` with the new `caught` goes out at most once a second.
- 2 s before zero the hunters are called back (`HUNT_STOP_MS`): no catch in the last 2 s; the stomp is from the stage.
  The decision at `closes + 250 ms` is mode A's.

Measured with scripted pupils who dodge (`python backend/tests/test_live_run.py --rounds 60`, 15 s): 2.0 catches a round
with 4 pupils, 6.0 with 24, 12.9 with 60; nobody more than twice; 95–99 % in the zone they chose at zero.

## 3. Screens

- Projector (`stand/rounds/run/pack.ts`): the boss model runs where the first hunter is, smaller copies (0.62 of its
  height) where the others are (`stand/bossCopies.ts`: the kit gives a loaded skeleton to one boss only, so a skeleton
  copy is loaded in advance and a hunter is drawn once its copy is there; before 31.10 the second hunter's copy threw on
  every frame and froze the chase with 13 players or more). The boss leaps off its stage to where the hunter is in
  0.45 s (`leap.ts`; it lands with a jolt and a ring of dust), and leaps back when the room calls the hunters off; a copy
  grows and shrinks in 0.3 s in a puff. Cues `hunt` (it leaves: a roar) and `caught` (a slam). The board says «Убегайте от
  Дедлайна и встаньте на верный ответ.» and a pill «Поймал N».
- A catch (`stand/actors.ts` `thrown`), from the frame in which the character's own position begins to fly: 0.45 s in the
  air, 70 units high, once over with its face to the hunter, down on its back, a slide to a stop with dust under it, up
  again before the room lets it run (1.5 s). The room moves it in a straight line and stops it dead; the picture follows
  that with a lag, so it slides.
- What a hunter does with its body is the same on both screens (`stand/hunt.ts`, release 59.6): the room says only
  where it is. Each hunter of a chase runs its own way (`Boss.setGait`: the boss sprints, the copies stomp with their
  fists up or leap); within `LUNGE_RANGE` of a character it may catch it deals a blow (`Boss.strike`, a different one
  each time: the pounce, the whirl, the ram), at most once in `LUNGE_EVERY`; at a catch the blow comes down at once on
  the hunter next to the caught character; while the room rests the hunter for its second it rings over its catch,
  and runs on when it moves again. (Before, the boss was put into «roar» at its first catch and kept it to the end of
  the chase: it slid with its arms up.)
- Phone: the 3D view plays the same round (`rounds/run`) with the hunters a fifth smaller, so that they do not hide the
  own hero; the flat view and the small map draw them too; the question card carries «Дедлайн гонится»; the own catch
  vibrates (40 ms) and the status line says «Дедлайн поймал вас. Бегите обратно».

## 4. Tests

backend/tests/test_live_run.py: the rounds, the hunters' time, number and distance, the warning, the throw and the hold,
walls and the stage, ghosts, who is spared, the messages a second, the decision, and whole classes of scripted pupils.
The e2e scripts accept a chase round losing at most as many answers as it had catches. Frontend: mixed.test.ts (the
state's fields), MixedHost.test.tsx (the board's line and pill).
