/**
 * The constructor's doors to a question that may have people (migration 20261223120000_constructor_drafts.sql). The
 * server decides whether a change waits; these only carry the question and the answer. A refusal by the rule is an
 * answer, not an error; errors are those of api/containers.ts (22023 a patch that breaks a question, P0002 no such
 * question or test of the caller's).
 */
import { supabase } from '../lib/supabase';
import { CONTAINER_ERROR_TEXT, ContainerApiError, run, type ItemKeyPatch } from './containers';
import type { Uuid } from '../types/container';
import type { ItemChange, ItemsDeletion, TestPeople } from '../types/itemRule';

/** The most questions one container_items_delete takes: a whole test. */
export const DELETE_MAX = 2100;

function shaped<T>(raw: unknown, what: string, fits: (body: Record<string, unknown>) => boolean): T {
  if (typeof raw === 'object' && raw !== null && fits(raw as Record<string, unknown>)) return raw as T;
  throw new ContainerApiError('unknown', CONTAINER_ERROR_TEXT.unknown, { detail: `bad shape: ${what}` });
}

/**
 * One question. `yes`: the author's «Поменять» after an ask (it never opens a closed one); `seen`: the content_rev the
 * page has, null when it has none. All four arguments always go: without p_yes the call is the old function's, which
 * asks nobody.
 */
export async function changeItem(itemId: Uuid, patch: ItemKeyPatch, options: { yes: boolean; seen: number | null }): Promise<ItemChange> {
  const raw = await run(
    supabase.rpc('container_item_update', { p_item_id: itemId, p_patch: patch, p_yes: options.yes, p_seen: options.seen }),
  );
  return shaped<ItemChange>(raw, 'container_item_update', (body) =>
    body.status === 'saved' ? typeof body.content_rev === 'number'
    : body.status === 'changed' ? typeof body.row === 'object' && body.row !== null
    : (body.status === 'ask' || body.status === 'closed') && typeof body.what === 'string');
}

/** Questions of one test, all of them or none; ids already gone are passed over. */
export async function deleteItems(containerId: Uuid, itemIds: Uuid[], yes: boolean): Promise<ItemsDeletion> {
  const raw = await run(supabase.rpc('container_items_delete', { p_container_id: containerId, p_item_ids: itemIds, p_yes: yes }));
  return shaped<ItemsDeletion>(raw, 'container_items_delete', (body) =>
    body.status === 'deleted' ? Array.isArray(body.ids) : (body.status === 'ask' || body.status === 'closed') && Array.isArray(body.items));
}

/** Who writes and who answered, for the page to say it beforehand. The numbers are a hint: the change itself decides. */
export async function fetchTestPeople(containerId: Uuid): Promise<TestPeople> {
  const raw = await run(supabase.rpc('container_items_people', { p_container_id: containerId }));
  return shaped<TestPeople>(raw, 'container_items_people', (body) => typeof body.writing === 'number' && Array.isArray(body.items));
}
