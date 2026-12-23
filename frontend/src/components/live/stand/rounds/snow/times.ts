/**
 * When things happen in «Снежки» on every screen. Seconds from the blow unless it says otherwise; the round's own
 * times (the throw, the volleys, the holds) are the room's, in lib/live/move/train.ts and its messages.
 */

/** The train has come to a stop this long before the round opens, after rolling in for this long, ms. */
export const STOP_BEFORE_MS = 1250;
export const ARRIVE_MS = 1750;
/** A countdown caught later than this before the opening has no arrival: the working picture at once, ms. */
export const ARRIVE_LEAST_MS = 2400;

/** The right wagon trembles and its snow swells. Nothing shows the right answer before this. */
export const TREMBLE_S = -0.35;
/** A wrong wagon tips this far towards the class, radians, in this time. */
export const TIP = 0.49;
export const TIP_S = 0.25;
/** The right wagon fires one ball for each right answer, at most so many, spread over this time; each flies so long. */
export const SHOTS = 40;
export const SHOTS_S = 0.5;
export const SHOT_FLIGHT_S = 0.55;
/** The snow of the tipped wagons leaves them, flies, and reaches the far row this much after the near one. */
export const SPILL_S = 0.08;
export const SPILL_FLIGHT_S = 0.34;
export const SPILL_WAVE_S = 0.3;
/** Every ball has hit the boss: he is a snowman, or he shakes it off. */
export const VERDICT_S = 1.1;
/** The right ones turn to the viewer and hop. */
export const CHEER_FROM_S = 1.3;
export const CHEER_UNTIL_S = 2.9;
/** Nobody was right: he laughs from here. */
export const TAUNT_S = 0.4;
/** The snowman shakes, then flies apart. */
export const STIR_S = 2.35;
export const BURST_S = 2.7;
/** The boss is himself again. */
export const REST_S = 4.1;
/** A picture that comes later than this shows how it ended, without the film. */
export const FILM_S = 1.5;
/** The camera: to the boss, and back. */
export const PUSH_FROM_S = -0.2;
export const PUSH_S = 0.8;
export const PULL_FROM_S = 2.55;
export const PULL_S = 0.7;
