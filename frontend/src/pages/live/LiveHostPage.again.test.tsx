/** «Ещё раз» after a game (LiveHostPage): the setup opens with the game just played, whatever the address said before. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { createFakeServer } from '../../lib/live/fake';
import type { Settings } from '../../lib/live/types';
import { saveHostInfo, saveHostToken } from '../../components/live/host/hostSession';
import { LiveHostView } from './LiveHostPage';

const BASE: Settings = { mode: 'boss', time_s: 20, speed: true, who: 'pin', chat_names: false };

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/** Makes a game with `settings`, ends it before a question, presses the way back to a new one; the address it opens. */
async function again(settings: Partial<Settings>, search: string): Promise<URLSearchParams> {
  const api = createFakeServer({ bots: 0, latencyMs: 0, demoPin: null });
  const g = await api.create({ quiz_id: 'q' }, { ...BASE, ...settings });
  saveHostToken(g.game_id, g.host_token);
  saveHostInfo(g.game_id, { title: 'Базы данных', joinUrl: g.join_url, containerId: 'c1', quizId: null, source: null, settings: null });
  await api.end(g.game_id, g.host_token);
  render(
    <MemoryRouter initialEntries={[`/live/${g.game_id}?flat=1${search}`]}>
      <Routes>
        <Route path="/live/new" element={<Where />} />
        <Route path="/live/:id" element={<LiveHostView gameId={g.game_id} api={api} />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  fireEvent.click(await screen.findByRole('button', { name: /Новая игра|Ещё раз/ }));
  const [path, query] = (await screen.findByTestId('where')).textContent!.split('?');
  expect(path).toBe('/live/new');
  return new URLSearchParams(query);
}

afterEach(cleanup);

describe('«Ещё раз»', () => {
  it('keeps the mini-games and the movement game of a battle', async () => {
    const p = await again({ stand_every: 3, round_kind: 'track' }, '');
    expect([p.get('c'), p.get('mini'), p.get('kind'), p.get('mode')]).toEqual(['c1', '3', 'track', null]);
  });

  it('says nothing of the movement game when they take turns, even if the setup was opened with one', async () => {
    const p = await again({ stand_every: 5 }, '&kind=snow&mode=stand');
    expect([p.get('mini'), p.get('kind'), p.get('mode')]).toEqual(['5', null, null]);
  });
});
