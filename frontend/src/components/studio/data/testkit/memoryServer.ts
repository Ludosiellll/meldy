/**
 * The server of the constructor made of memory, for the tests of the data and for looking at the sheet without a
 * database. It answers as migration 20261223120000_constructor_drafts does (konstr/server.md), and is as strict: what
 * PostgreSQL would refuse is refused here, everything crosses the wire as JSON and comes back as jsonb keeps it. The
 * other side is in its hands too: pupils, another tab, a network that loses the request or only its answer.
 */
import { ContainerApiError } from '../../../../api/containers';
import type { StoredDrafts } from '../../../../api/testDocs';
import { foresee } from '../../../../lib/studio/changeRule';
import { docProblems, isObj, jsonbTextBytes } from '../../../../lib/studio/doc';
import { lackOf, sheetDraft } from '../../../../lib/studio/sheetModel';
import type { ItemInput, ItemPatch, TestItem, Uuid } from '../../../../types/container';
import type { ItemPeople } from '../../../../types/itemRule';
import { NOBODY } from '../../../../types/sheet';
import type { TestDoc } from '../../../../types/testDoc';
import { patchedRow } from '../../../containers/keys/editorModel';
import { itemFromInput } from '../../../test/buildModel';
import type { SheetServer, StoredRow } from '../sheetServer';

export type Fault = 'offline' | 'lost' | { code: string; detail?: string } | null;
export interface MemoryPeople extends ItemPeople {
  /** How many chose each option, by its place in the row. */
  picked: number[];
}
export interface Call {
  name: keyof SheetServer;
  args: unknown[];
}
export interface MemoryServer extends SheetServer {
  readonly rowsById: Map<Uuid, StoredRow>;
  /** The page as the table keeps it. */
  stored: { doc: TestDoc; rev: number; drafts: StoredDrafts } | null;
  title: string;
  writing: number;
  percentsOf: Map<Uuid, number>;
  meet: (id: Uuid, people: Partial<MemoryPeople>) => void;
  /** Asked before every call: what goes wrong with this one. */
  fault: (call: Call) => Fault;
  /** How long an answer is on its way, ms; 0: the next turn. */
  pause: number;
  calls: Call[];
  /** The most writing calls that were on their way together. */
  atOnce: number;
}

/** jsonb keeps the keys by their length, then by their letters, and no undefined. */
function jsonb<T>(value: T): T {
  if (Array.isArray(value)) return value.map(jsonb) as T;
  if (!isObj(value)) return value;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  return Object.fromEntries(keys.map((key) => [key, jsonb(value[key])])) as T;
}
const wire = <T,>(value: T): T => {
  const text = JSON.stringify(value);
  if (text === undefined) return value;
  if (/\\u0000|\\ud[89a-f]/i.test(text.replace(/\\\\/g, ''))) throw new ContainerApiError('22P05', 'unsupported Unicode escape sequence', { status: 400 });
  return JSON.parse(text) as T;
};
const refused = (detail: string) => new ContainerApiError('22023', 'Не получилось сохранить: в вопросе ошибка.', { status: 400, detail });
const same = (a: unknown, b: unknown) => JSON.stringify(jsonb(a)) === JSON.stringify(jsonb(b));

/** A question no table would take. Without its right answer it may stand there: nobody is given it. */
function problemOf(item: TestItem): string | null {
  // test_items_options_check, …_correct_check, …_answers_check: a kind keeps nothing of the kind it was before.
  if (['short', 'number', 'cloze', 'essay'].includes(item.kind) && item.options.length + item.correct.length > 0) return 'options';
  if (['single', 'multiple', 'order', 'essay'].includes(item.kind) && item.answers.length > 0) return 'answers';
  const lack = lackOf(sheetDraft(item));
  if (item.correct.some((at) => at < 0 || at >= item.options.length)) return 'correct';
  return lack === null || (lack === 'answer' && item.kind !== 'short') ? null : lack;
}

export function memoryServer({ containerId = '00000000-0000-4000-8000-000000000001', title = 'Новый тест', rows = [], doc = null }: {
  containerId?: Uuid; title?: string; rows?: readonly StoredRow[]; doc?: TestDoc | null;
} = {}): MemoryServer {
  const people = new Map<Uuid, MemoryPeople>();
  const refs = new Map<string, Uuid>();
  let made = 0;
  let flying = 0;
  const who = (id: Uuid): MemoryPeople => people.get(id) ?? { ...NOBODY, picked: [] };
  const counts = ({ shown, answered, writing, members }: ItemPeople): ItemPeople => ({ shown, answered, writing, members });
  const has = (id: Uuid) => { const { shown, answered, writing, members } = who(id); return shown + answered + writing + members > 0; };

  /** One call: out, there, back — each of the three may fail in its own way. */
  async function call<T>(name: keyof SheetServer, args: unknown[], work: () => T): Promise<T> {
    const writes = !['page', 'rows', 'people', 'percents'].includes(name);
    const entry: Call = { name, args: args.map((arg) => wire(arg)) };
    server.calls.push(entry);
    if (server.calls.length > 5000) throw new Error('the page asks without end');
    if (writes) server.atOnce = Math.max(server.atOnce, (flying += 1));
    try {
      const fault = server.fault(entry);
      const wait = () => (server.pause ? new Promise<void>((done) => { setTimeout(done, server.pause); }) : Promise.resolve());
      await wait();
      if (fault === 'offline') throw new ContainerApiError('network', 'Нет связи с сервером.', { status: 0 });
      if (fault && fault !== 'lost') throw new ContainerApiError(fault.code, 'Сервер не ответил. Попробуйте ещё раз.', { status: 500, detail: fault.detail });
      const answer = wire(work());
      if (fault === 'lost') throw new ContainerApiError('network', 'Нет связи с сервером.', { status: 0 });
      return answer;
    } finally {
      if (writes) flying -= 1;
    }
  }

  const server: MemoryServer = {
    rowsById: new Map(rows.map((row) => [row.id, row])),
    stored: doc && { doc: jsonb(wire(doc)), rev: 1, drafts: {} },
    title, writing: 0, percentsOf: new Map(), pause: 0, calls: [], atOnce: 0,
    fault: () => null,
    meet: (id, some) => { people.set(id, { ...who(id), ...some }); },

    page: () => call('page', [], () => server.stored && { container_id: containerId, ...server.stored, updated_at: '' }),
    rows: (ids) => call('rows', [ids], () => [...server.rowsById.values()].filter((row) => !ids || ids.includes(row.id))),
    people: () => call('people', [], () => ({ writing: server.writing, items: [...server.rowsById.keys()].filter(has).map((id) => ({ item_id: id, ...counts(who(id)) })) })),
    percents: () => call('percents', [], () => [...server.percentsOf].filter(([id]) => server.rowsById.has(id)).map(([item_id, percent]) => ({ item_id, shown: 12, credit: (12 * percent) / 100 }))),

    change: (id, patch, yes, seen) => call('change', [id, patch, yes, seen], () => {
      const row = server.rowsById.get(id);
      if (!row) throw new ContainerApiError('P0002', 'Этого вопроса больше нет.', { status: 400 });
      const stale = seen !== row.content_rev;
      const next: StoredRow = { ...row, ...patchedRow(wire(patch) as ItemPatch, row.rev) };
      const content = Object.keys(patch).filter((field) => !same(row[field as keyof TestItem], next[field as keyof TestItem]));
      const saved = { status: 'saved' as const, id, rev_changed: false, doubts_resolved: 0, ai_key: row.flags.includes('ai_key'), points: row.points ?? 1 };
      if (!content.length) return { ...saved, rev: row.rev, content_rev: row.content_rev, ...(stale ? { row } : {}) };
      const problem = problemOf(next);
      if (stale) return { status: 'changed' as const, row };
      if (problem) throw refused(problem);
      const own = who(id);
      const [was, now] = [sheetDraft(row), sheetDraft(next)];
      if (lackOf(was) === null && lackOf(now) === 'answer' && has(id)) return { status: 'closed' as const, what: 'no_key' as const, chosen: 0, ...counts(own) };
      const held = foresee(was, now, own, (option) => own.picked[option] ?? 0);
      if (held && !(yes && held.status === 'ask')) return { chosen: 0, ...held } as Awaited<ReturnType<SheetServer['change']>>;
      const key = content.some((field) => ['kind', 'options', 'correct', 'answers', 'tolerance', 'unit'].includes(field));
      // The number is not counted by the page: here it grows by more than one on purpose.
      const written: StoredRow = { ...next, rev: row.rev + (key ? 1 : 0), content_rev: row.content_rev + 2 };
      if (key) written.flags = written.flags.filter((flag) => flag !== 'ai_key');
      server.rowsById.set(id, written);
      return { ...saved, rev: written.rev, rev_changed: key, content_rev: written.content_rev };
    }),

    add: (subjectId, inputs) => call('add', [subjectId, inputs], () => {
      const fresh = inputs.filter((input) => !refs.has(input.ref) || !server.rowsById.has(refs.get(input.ref)!));
      if (server.rowsById.size + fresh.length > 2000) throw new ContainerApiError('MC007', 'В тесте уже 2000 вопросов.', { status: 400 });
      const items = inputs.map((input) => itemFromInput(wire(input) as ItemInput, '', 0, subjectId, containerId));
      items.forEach((item, at) => { const problem = problemOf(item); if (problem) throw refused(`item ${at + 1}: ${problem}`); });
      return inputs.map((input, at) => {
        const known = refs.get(input.ref);
        if (known && server.rowsById.has(known)) return { ref: input.ref, id: known };
        const id = `10000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`;
        refs.set(input.ref, id);
        server.rowsById.set(id, { ...items[at], id, position: server.rowsById.size + 1, content_rev: 1, import_ref: input.ref });
        return { ref: input.ref, id };
      });
    }),

    remove: (ids, yes) => call('remove', [ids, yes], () => {
      if (ids.length < 1 || ids.length > 2100) throw refused('items');
      const here = ids.filter((id) => server.rowsById.has(id));
      const met = here.filter(has).map((id) => ({ item_id: id, ...counts(who(id)) }));
      const writing = met.some((entry) => entry.writing > 0);
      if (writing || (met.length && !yes)) return { status: writing ? 'closed' as const : 'ask' as const, what: 'delete' as const, items: met };
      for (const id of here) { server.rowsById.delete(id); people.delete(id); }
      return { status: 'deleted' as const, ids: here };
    }),

    save: (next, rev, drafts) => call('save', [next, rev, drafts], () => {
      if (!next && !drafts) throw refused('doc');
      if (drafts && Object.keys(drafts).length && (drafts as { v?: unknown }).v !== 1) throw refused('drafts');
      if (drafts && jsonbTextBytes(drafts) > 262_144) throw refused('drafts_size');
      if (!next && !server.stored && rev === 0) throw refused('doc');
      if (rev !== (server.stored?.rev ?? 0)) throw new ContainerApiError('MC020', 'Тест изменили в другой вкладке.', { status: 400, detail: 'stale' });
      const problem = next && docProblems(wire(next), server.rowsById.keys(), containerId)[0];
      if (problem) throw refused(problem);
      server.stored = {
        doc: next ? jsonb(wire(next)) : server.stored!.doc,
        drafts: drafts ? jsonb(wire(drafts)) : server.stored?.drafts ?? {},
        rev: rev + 1,
      };
      return { rev: rev + 1, updated_at: '' };
    }),
    rename: (name) => call('rename', [name], () => {
      if (!name || name.length > 200) throw refused('title');
      server.title = name;
    }),
  };
  return server;
}
