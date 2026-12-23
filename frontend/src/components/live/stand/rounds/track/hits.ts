/**
 * Who hit whom. The room sends no word of a hit: only the character's flag rises and it is pushed. What struck it is
 * told from the course's own formulas at the moment the flag rose. Pure.
 */
import { track } from '../../../../../lib/live/move';

export type Hit = { by: 'bar' | 'ball'; index: number };

/** A bar or a ball this far from where a hit counts is not the one (the picture is a few ticks behind the room). */
const REACH = 70;

/** How far a point is from the bar's arms, and from its end past them. */
export function barDistance(bar: track.Bar, t: number, x: number, y: number): number {
  const a = track.barAngle(bar, t);
  const dx = x - bar.x;
  const dy = y - bar.y;
  const along = Math.abs(dx * Math.cos(a) + dy * Math.sin(a));
  const across = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
  return Math.hypot(across, Math.max(0, along - track.BAR_R));
}

/** What hit a character that was at x, y at `t` ms of the round; null: nothing was near (it is told as a stumble). */
export function whatHit(c: track.Course, balls: readonly track.Ball[], t: number, x: number, y: number): Hit | null {
  let best: Hit | null = null;
  let least = REACH;
  if (track.barsDown(c, t - 200)) {
    c.bars.forEach((bar, index) => {
      const d = barDistance(bar, t, x, y) - track.BAR_HALF;
      if (d < least) [best, least] = [{ by: 'bar', index }, d];
    });
  }
  balls.forEach((ball, index) => {
    const by = track.ballY(c, ball, t);
    if (by === null) return;
    const d = Math.hypot(x - ball.x, y - by) - track.BALL_R - 6;
    if (d < least) [best, least] = [{ by: 'ball', index }, d];
  });
  return best;
}
