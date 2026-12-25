import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestItem } from '../../../types/container';
import { item } from '../../containers/testkit/fixtures';

/** The questions of a test, a thousand rows and a hundred ids at a time, and only those that changed since they were read. */
const db = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, asked: [] as string[] }));
vi.mock('../../../lib/supabase', () => {
  const from = () => {
    let ids: string[] | null = null;
    let [first, last] = [0, 999];
    let columns = '';
    const query = {
      select: (names: string) => { columns = names; return query; },
      eq: () => query,
      order: () => query,
      in: (_: string, list: string[]) => { ids = list; return query; },
      range: (a: number, b: number) => { [first, last] = [a, b]; return query; },
      then: (done: (answer: unknown) => unknown) => {
        db.asked.push(ids ? `rows ${ids.length}` : `marks ${first}`);
        const found = db.rows.filter((row) => !ids || ids.includes(row.id as string)).slice(first, last + 1);
        const names = columns.split(',').map((name) => name.trim());
        return Promise.resolve({ data: found.map((row) => Object.fromEntries(names.map((name) => [name, row[name]]))), error: null }).then(done);
      },
    };
    return query;
  };
  return { supabase: { from } };
});
import { sheetServer } from './sheetServer';

const TEST = '00000000-0000-4000-8000-000000000001';
const row = (n: number, at = 'monday') => ({ ...item({ id: `q${n}`, position: n, stem: `Вопрос ${n}`, container_id: TEST }), updated_at: at, content_rev: n, import_ref: n % 2 ? `q:block${n}` : null });

beforeEach(() => { db.asked = []; db.rows = Array.from({ length: 2000 }, (_, at) => row(at + 1)); });

describe('the questions of a test', () => {
  it('come whole however many there are', async () => {
    const rows = await sheetServer(TEST, () => []).rows();
    expect(rows).toHaveLength(2000);
    expect(new Map(rows.map((one) => [one.id, one])).get('q1999')).toMatchObject({ stem: 'Вопрос 1999', content_rev: 1999, import_ref: 'q:block1999' });
    expect(db.asked).toEqual(['marks 0', 'marks 1000', 'marks 2000', ...Array.from({ length: 20 }, () => 'rows 100')]);
  });
  it('are read again only where they changed since the page had them', async () => {
    const known = db.rows.map(({ content_rev: _rev, import_ref: _ref, ...rest }) => rest) as unknown as TestItem[];
    db.rows[4] = { ...row(5, 'tuesday'), stem: 'Другой', content_rev: 9 };
    const rows = await sheetServer(TEST, () => known).rows();
    expect(db.asked.filter((what) => what.startsWith('rows'))).toEqual(['rows 1']);
    expect(rows).toHaveLength(2000);
    expect(rows.find((one) => one.id === 'q5')).toMatchObject({ stem: 'Другой', content_rev: 9 });
    expect(rows.find((one) => one.id === 'q6')).toMatchObject({ stem: 'Вопрос 6', content_rev: 6, import_ref: null });
  });
});
