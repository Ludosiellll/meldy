import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KIND_PLAYER, ZONE_SHIFT, type Pose } from '../../../lib/live/move';
import type { HostSound } from '../host/sound';
import type { StandRoom } from './room';
import { useStageScene } from './useStageScene';

vi.mock('./scene', () => ({
  StandScene: class {
    start = () => Promise.reject(new Error('no GPU'));
    dispose = () => undefined;
    setLooks = () => undefined;
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('a computer without 3D: the clock runs and the answers are counted all the same', async () => {
  const state = { t: 'stand', k: 'state', phase: 'open', qi: 0, opens: 0, closes: 20_000, floor: 'up', q: { text: 'q', options: ['a', 'b'] }, res: null };
  let now = 5_000;
  const client = {
    stand: { hello: null, state },
    serverNow: () => now,
    frameInto: (out: Map<number, Pose>) => {
      out.set(1, { x: 0, y: 0, flags: KIND_PLAYER | (2 << ZONE_SHIFT) });
      out.set(2, { x: 0, y: 0, flags: KIND_PLAYER | (2 << ZONE_SHIFT) });
      return 0;
    },
  };
  const room = { client } as unknown as StandRoom;
  const sound = { count: vi.fn() } as unknown as HostSound;
  const margins = { top: 0, bottom: 0 };
  const roster: never[] = [];
  function Board() {
    const s = useStageScene({ room, bossKind: 'clock', sound, rs: state as never, roster, battle: false, margins });
    return (
      <>
        <canvas ref={s.canvasRef} />
        <div ref={s.timerRef} role="timer">
          <b />
        </div>
        <i data-testid="b" ref={(el) => void (s.countRefs.current[1] = el)} />
        {s.failed ? <p>нет 3D</p> : null}
      </>
    );
  }
  render(<Board />);
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByText('нет 3D')).toBeInTheDocument();
  expect(screen.getByRole('timer')).toHaveTextContent('15');
  expect(screen.getByTestId('b')).toHaveTextContent('2');
  now = 18_500;
  act(() => void vi.advanceTimersByTime(250));
  expect(screen.getByRole('timer')).toHaveTextContent('2');
  expect(screen.getByRole('timer')).toHaveAttribute('data-hot');
});
