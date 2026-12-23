import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestItem } from '../../types/container';

const state = vi.hoisted(() => ({ data: null as unknown }));
vi.mock('../../api/containers', () => ({ reorderItems: vi.fn() }));
vi.mock('../../lib/containers/hooks', () => ({
  useContainerData: () => ({ data: state.data, loading: false, offline: false, unavailable: false, error: null, gone: false, reload: vi.fn() }),
}));

import { item, subject, summary } from '../containers/testkit/fixtures';
import { useBuild } from './useBuild';

const SUBJECT = 'subject-1';
const READ = [1, 2, 3].map((n) => item({ id: `q-${n}`, subject_id: SUBJECT, position: n, stem: `Вопрос ${n}` }));

const read = (items: TestItem[]) => {
  state.data = { summary: summary({ subjects: [subject({ id: SUBJECT })] }), items, planInput: null, oralWithoutPoints: 0 };
};
const build = () => renderHook(() => useBuild('c-1'), { wrapper: MemoryRouter }).result;

/* The studio's page and list are drawn row by row, each block of its own row object: a row nothing changed must stay the
   same object, or saving one question draws all two thousand again. */

beforeEach(() => read(READ));

describe('useBuild: a row nothing changed stays the same object', () => {
  it('as read', () => {
    const result = build();
    result.current.items.forEach((row, at) => expect(row).toBe(READ[at]));
  });

  it('one question saved: the others are the objects they were', () => {
    const result = build();
    act(() => result.current.patchLocal('q-2', { stem: 'Другой', rev: 2 }));
    expect(result.current.items[1]).toMatchObject({ id: 'q-2', stem: 'Другой', rev: 2, position: 2 });
    expect(result.current.items[0]).toBe(READ[0]);
    expect(result.current.items[2]).toBe(READ[2]);
  });

  it('a question saved before stays the same object while another is saved, added or deleted', () => {
    const result = build();
    act(() => result.current.patchLocal('q-2', { stem: 'Другой' }));
    const saved = result.current.items[1];
    act(() => result.current.patchLocal('q-1', { stem: 'Первый' }));
    expect(result.current.items[1]).toBe(saved);
    act(() => result.current.addLocal([item({ id: 'q-4', subject_id: SUBJECT, position: 4 })]));
    act(() => result.current.dropLocal('q-3'));
    expect(result.current.items.map((row) => row.id)).toEqual(['q-1', 'q-2', 'q-4']);
    expect(result.current.items[1]).toBe(saved);
  });

  it('saved twice: the later words, laid over the earlier', () => {
    const result = build();
    act(() => result.current.patchLocal('q-2', { stem: 'Другой', code: true }));
    act(() => result.current.patchLocal('q-2', { stem: 'Третий' }));
    expect(result.current.items[1]).toMatchObject({ stem: 'Третий', code: true, options: READ[1].options });
  });

  it('read again: a changed question comes from the new read with this visit’s changes over it', () => {
    const { result, rerender } = renderHook(() => useBuild('c-1'), { wrapper: MemoryRouter });
    act(() => result.current.patchLocal('q-2', { stem: 'Другой' }));
    read(READ.map((row) => ({ ...row, file_no: `№ ${row.position}` })));
    rerender();
    expect(result.current.items[1]).toMatchObject({ stem: 'Другой', file_no: '№ 2' });
  });
});
