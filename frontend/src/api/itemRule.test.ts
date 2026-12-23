import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ supabase: { rpc }, supabaseAnonKey: 'anon-key' }));

import { ContainerApiError } from './containers';
import { changeItem, deleteItems, fetchTestPeople } from './itemRule';
import { sendAnswers } from './quizzes';

const EXAM = '11111111-2222-4333-8444-555555555555';
const ITEM = '22222222-3333-4444-8555-666666666666';
const people = { shown: 12, answered: 12, writing: 0, members: 4 };
const answers = (data: unknown) => rpc.mockResolvedValue({ data, error: null, status: 200 });

beforeEach(() => rpc.mockReset());

describe('api/itemRule: changeItem', () => {
  it('always sends all four arguments: with two the server would run the function that asks nobody', async () => {
    answers({ status: 'saved', id: ITEM, rev: 1, content_rev: 2, rev_changed: false, doubts_resolved: 0, ai_key: false, points: 1 });
    await changeItem(ITEM, { stem: 'Сколько?' }, { yes: false, seen: null });
    expect(rpc).toHaveBeenCalledWith('container_item_update', { p_item_id: ITEM, p_patch: { stem: 'Сколько?' }, p_yes: false, p_seen: null });
  });

  it('gives an ask, a closed and a change of another tab as answers, not as errors', async () => {
    for (const body of [
      { status: 'ask', what: 'key', ...people, chosen: 0 },
      { status: 'closed', what: 'removed', ...people, chosen: 3 },
      { status: 'changed', row: { id: ITEM, content_rev: 7 } },
    ]) {
      answers(body);
      await expect(changeItem(ITEM, { correct: [1] }, { yes: true, seen: 6 })).resolves.toEqual(body);
    }
  });

  it('refuses a body it cannot read: the page must not take it for «saved»', async () => {
    for (const body of [null, {}, { id: ITEM, rev: 2, rev_changed: true }, { status: 'ask' }, { status: 'changed' }]) {
      answers(body);
      await expect(changeItem(ITEM, {}, { yes: false, seen: 1 })).rejects.toBeInstanceOf(ContainerApiError);
    }
  });

  it('a patch that breaks the question is 22023, no answer is the network', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'invalid patch', details: 'points' }, status: 400 });
    await expect(changeItem(ITEM, { points: 0 }, { yes: false, seen: 1 })).rejects.toMatchObject({ code: '22023', detail: 'points' });
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed' }, status: 0 });
    await expect(changeItem(ITEM, {}, { yes: false, seen: 1 })).rejects.toMatchObject({ code: 'network' });
  });
});

describe('api/itemRule: deleteItems, fetchTestPeople', () => {
  it('asks first and names the questions that have people', async () => {
    const asked = { status: 'ask', what: 'delete', items: [{ item_id: ITEM, ...people }] };
    answers(asked);
    await expect(deleteItems(EXAM, [ITEM], false)).resolves.toEqual(asked);
    expect(rpc).toHaveBeenCalledWith('container_items_delete', { p_container_id: EXAM, p_item_ids: [ITEM], p_yes: false });
    answers({ status: 'deleted', ids: [ITEM] });
    await expect(deleteItems(EXAM, [ITEM], true)).resolves.toEqual({ status: 'deleted', ids: [ITEM] });
  });

  it('reads who writes and who answered', async () => {
    const body = { writing: 3, items: [{ item_id: ITEM, ...people }] };
    answers(body);
    await expect(fetchTestPeople(EXAM)).resolves.toEqual(body);
    answers([]);
    await expect(fetchTestPeople(EXAM)).rejects.toBeInstanceOf(ContainerApiError);
  });
});

describe('api/quizzes: sendAnswers', () => {
  it('passes on the answers the server left out', async () => {
    const body = { saved: 1, server_now: '2026-12-23T10:00:00Z', deadline_at: null, skipped: [{ item_id: ITEM, why: 'changed' }] };
    answers(body);
    await expect(sendAnswers(EXAM, [{ item_id: ITEM, chosen: [0] }])).resolves.toEqual(body);
  });
});
