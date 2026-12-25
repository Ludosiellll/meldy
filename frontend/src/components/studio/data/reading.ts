/**
 * The test for those who read it whole: what a pupil gets now, what stands on the sheet, the check's «Исправить» and
 * «Править текстом». A question keeps its item while its words are the same, so a reader redraws only what changed.
 */
import { applyFix } from '../../../lib/studio/checker';
import { foresee } from '../../../lib/studio/changeRule';
import { DEFAULT_TITLE } from '../../../lib/studio/doc';
import { rowTakes } from '../../../lib/studio/questionEdits';
import { cleanDraft, lackOf, sheetDraft, sheetKind } from '../../../lib/studio/sheetModel';
import type { TestItem } from '../../../types/container';
import { isNewRef, newRef, type SheetData, type SheetDraft, type SheetPage, type TextPlan } from '../../../types/sheet';
import type { QuestionBlock } from '../../../types/testDoc';
import { inputOf, patchedRow, patchOf } from '../../containers/keys/editorModel';
import { itemFromInput } from '../../test/buildModel';
import { originOf, type Core } from './sheetCore';

/** What the acts lend: the ways the page and a question are changed there. */
export interface Changing {
  edit: SheetData['edit'];
  remove: SheetData['remove'];
  page: (change: Parameters<SheetData['change']>[0]) => void;
  /** Many questions and the page as one step. */
  replace: (doc: SheetPage['doc'], drafts: ReadonlyMap<string, SheetDraft>) => void;
}

export function createReading(core: Core, acts: Changing): Pick<SheetData, 'seen' | 'written' | 'fix' | 'planText' | 'applyText'> {
  const made = new WeakMap<SheetDraft, { item: TestItem; n: number; points: number; id: string }>();
  let last: { doc: unknown; questions: unknown; seen: SheetPage; written: SheetPage } | null = null;

  function itemOf(block: QuestionBlock, n: number, draft: SheetDraft): TestItem {
    const { id, points } = { id: core.rowId(block.id), points: block.points };
    const kept = made.get(draft);
    if (kept && kept.id === id && kept.n === n && kept.points === points) return kept.item;
    const row = core.rows.get(block.id)?.item;
    const patch = row && patchOf(row, cleanDraft(draft));
    const words = row ? { ...row, ...(patch ? patchedRow(patch, row.rev) : {}) } : itemFromInput(inputOf(cleanDraft(draft), '', newRef(block.id)), id, n, core.meta.subjectId, core.meta.testId);
    const item: TestItem = { ...words, position: n, points };
    made.set(draft, { item, n, points, id });
    return item;
  }
  function read() {
    const { doc, questions, numbers } = core.state;
    if (last?.doc === doc && last.questions === questions) return last;
    const asked = doc.blocks.filter((block): block is QuestionBlock => block.type === 'question');
    const named = { ...doc, title: doc.title.trim() ? doc.title : DEFAULT_TITLE };
    // A question met before stands in the words of its row; one just finished is on its way there.
    const whole = new Map(asked.flatMap((block) => {
      const row = core.rows.get(block.id);
      const { draft, lack } = questions.get(block.id)!;
      return row ? (lackOf(row.draft) ? [] : [[block.id, row.draft] as const]) : lack ? [] : [[block.id, draft] as const];
    }));
    last = {
      doc, questions,
      written: { doc: named, items: asked.map((block) => itemOf(block, numbers.get(block.id)!, questions.get(block.id)!.draft)) },
      seen: {
        doc: { ...named, blocks: doc.blocks.filter((block) => block.type !== 'question' || whole.has(block.id)) },
        items: asked.flatMap((block) => { const draft = whole.get(block.id); return draft ? [itemOf(block, numbers.get(block.id)!, draft)] : []; }),
      },
    };
    return last;
  }
  const blocksByItem = () => new Map(core.state.doc.blocks.flatMap((block) => (block.type === 'question' ? [[block.item_id, block.id] as const] : [])));

  return {
    seen: () => read().seen,
    written: () => read().written,
    fix: (fix) => {
      const { doc, items } = read().written;
      const { doc: fixed, updates, removes } = applyFix(fix, doc, items);
      const blocks = blocksByItem();
      for (const { id, patch } of updates) {
        const item = items.find((entry) => entry.id === id);
        const block = blocks.get(id);
        if (item && block) acts.edit(block, () => sheetDraft({ ...item, ...patch } as TestItem));
      }
      if (removes.length) for (const id of removes) acts.remove(blocks.get(id) ?? '');
      else if (fixed !== doc) acts.page((now) => ({ ...fixed, title: now.title }));
    },
    planText: (result) => {
      const { items } = read().written;
      const [byId, blocks, { numbers, questions }] = [new Map(items.map((item) => [item.id, item])), blocksByItem(), core.state];
      const plan: TextPlan = { result, closed: [], removed: [], removedAnswered: 0, asks: [] };
      for (const itemId of result.removes) {
        const id = blocks.get(itemId);
        if (id === undefined) continue;
        const [n, who] = [numbers.get(id)!, core.peopleOf(id)];
        if (who.writing) plan.closed.push({ n, kind: questions.get(id)!.kind, hold: { status: 'closed', what: 'delete', chosen: 0, ...who } });
        plan.removed.push(n);
        plan.removedAnswered = Math.max(plan.removedAnswered, who.answered);
      }
      for (const { id: itemId, patch } of result.updates) {
        const id = blocks.get(itemId);
        const [row, item] = [id === undefined ? undefined : core.rows.get(id), byId.get(itemId)];
        if (id === undefined || !row || !item) continue;
        const next = sheetDraft({ ...item, ...patch } as TestItem);
        const held = rowTakes(row, next) ? foresee(row.draft, next, core.peopleOf(id)) : null;
        if (held?.status === 'closed') plan.closed.push({ n: numbers.get(id)!, kind: sheetKind(row.draft), hold: held });
        else if (held) plan.asks.push(numbers.get(id)!);
      }
      return plan;
    },
    applyText: ({ result }) => {
      const byId = new Map(read().written.items.map((item) => [item.id, item]));
      const blocks = blocksByItem();
      const drafts = new Map<string, SheetDraft>();
      for (const { id: itemId, patch } of result.updates) {
        const [id, item] = [blocks.get(itemId), byId.get(itemId)];
        if (id !== undefined && item) drafts.set(id, sheetDraft({ ...item, ...patch } as TestItem));
      }
      const adds = new Map(result.adds.map((add) => [add.ref, add]));
      const page = result.doc.blocks.map((block) => {
        const add = block.type === 'question' ? adds.get(block.item_id) : undefined;
        if (block.type !== 'question' || !add) return block;
        core.origins.set(block.id, originOf(add, null));
        drafts.set(block.id, sheetDraft(itemFromInput(add, add.ref, 1, core.meta.subjectId, core.meta.testId)));
        return { ...block, item_id: newRef(block.id) };
      });
      // The author has read who answered the questions that go, and agreed (TextPlan.removedAnswered).
      for (const itemId of result.removes) {
        const id = blocks.get(itemId);
        if (id !== undefined && !isNewRef(itemId)) core.agreedGone.add(id);
      }
      const { title } = result.doc;
      acts.replace({ ...result.doc, title: title === DEFAULT_TITLE && !core.state.doc.title.trim() ? '' : title, blocks: page }, drafts);
    },
  };
}
