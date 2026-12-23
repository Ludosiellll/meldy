/**
 * Who has answered and who writes now, and how many got a question right. All of it is a hint for the page (the server
 * decides at every change by itself), so a reading that failed says nothing and leaves what was known.
 */
import { sameValue } from '../../../lib/studio/doc';
import { NOBODY } from '../../../types/sheet';
import type { Core } from './sheetCore';

export async function refreshPeople(core: Core): Promise<void> {
  const read = await core.server.people().catch(() => null);
  if (!read) return;
  const now = new Map(read.items.map(({ item_id, shown, answered, writing, members }) => [item_id, { shown, answered, writing, members }]));
  const changed: string[] = [];
  for (const [id, { item }] of core.rows) {
    const who = now.get(item.id) ?? NOBODY;
    if (sameValue(who, core.people.get(item.id) ?? NOBODY)) continue;
    core.people.set(item.id, who);
    changed.push(id);
  }
  if (changed.length || read.writing !== core.state.writing) core.publish(changed, { writing: read.writing });
}

export async function readPercents(core: Core): Promise<void> {
  const read = await core.server.percents().catch(() => null);
  if (!read) return;
  for (const percent of read) core.percents.set(percent.item_id, percent);
  const changed = [...core.rows].filter(([, { item }]) => core.percents.has(item.id)).map(([id]) => id);
  if (changed.length) core.publish(changed);
}
