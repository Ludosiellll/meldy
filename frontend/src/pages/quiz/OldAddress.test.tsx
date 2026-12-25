import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ listQuizzes: vi.fn(), quizResults: vi.fn() }));
vi.mock('../../api/quizzes', () => api);

import { OldLinks, OldQuick } from './OldAddress';

/* The addresses that were handed out before «Отправить» (App.tsx has the same routes). */

const Where = () => { const { pathname, search } = useLocation(); return <output>{pathname + search}</output>; };
async function from(address: string) {
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/tests/quick" element={<OldQuick />} />
        <Route path="/tests/quick/:id" element={<OldQuick />} />
        <Route path="/exams/c/:id/quizzes" element={<OldLinks to="list" />} />
        <Route path="/exams/c/:id/quizzes/new" element={<OldLinks to="new" />} />
        <Route path="/exams/c/:id/quizzes/:quizId/edit" element={<OldLinks to="edit" />} />
        <Route path="/exams/c/:id/quizzes/:quizId/link" element={<OldLinks to="link" />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  return screen.getByRole('status').textContent;
}
beforeEach(() => { api.listQuizzes.mockReset(); api.quizResults.mockReset(); });
afterEach(() => cleanup());

describe('the old addresses', () => {
  it('of the links lead to «Отправить»', async () => {
    for (const [old, now] of [
      ['/exams/c/c1/quizzes', '/exams/c/c1/send'],
      ['/exams/c/c1/quizzes/new?all=1&design=1', '/exams/c/c1/send?new=1'],
      ['/exams/c/c1/quizzes/q1/edit', '/exams/c/c1/send?edit=q1'],
      ['/exams/c/c1/quizzes/q1/link', '/exams/c/c1/send?link=q1'],
    ]) {
      expect(await from(old)).toBe(now);
      cleanup();
    }
  });
  it('/tests/quick is a new test with the paste open', async () => {
    expect(await from('/tests/quick')).toBe('/tests/new?paste=1');
  });
  it('/tests/quick/:id finds the test by its own id, or by the id of a link', async () => {
    api.listQuizzes.mockResolvedValueOnce([{ id: 'q2' }, { id: 'q1' }]);
    expect(await from('/tests/quick/c1')).toBe('/exams/c/c1/send?link=q1');
    cleanup();
    api.listQuizzes.mockResolvedValueOnce([]);
    expect(await from('/tests/quick/c1')).toBe('/exams/c/c1/send');
    cleanup();
    api.listQuizzes.mockRejectedValueOnce(new Error('P0002'));
    api.quizResults.mockResolvedValueOnce({ quiz: { id: 'q1', container_id: 'c1' } });
    expect(await from('/tests/quick/q1')).toBe('/exams/c/c1/send?link=q1');
  });
});
