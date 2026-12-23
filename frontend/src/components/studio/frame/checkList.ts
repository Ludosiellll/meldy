/**
 * «Проверить тест» as rows (konstr/DESIGN.md §3): what pupils will not see, what is worth a look, the table of answers.
 * What is wrong comes from the one checker (lib/studio/checker.ts); here it gets the words of the sheet, and the
 * questions that wait for their author come first.
 */
import { checkTest, type Fix, type Hint } from '../../../lib/studio/checker';
import { headOf, sheetDraft } from '../../../lib/studio/sheetModel';
import type { TestItem } from '../../../types/container';
import { waitsFor, type SheetData, type SheetState } from '../../../types/sheet';
import { keyLine, lackWords, sheetWords, waitWords } from '../copySheet';

export interface CheckRow {
  key: string;
  /** The block the press goes to; null: the test as a whole. */
  id: string | null;
  n: number | null;
  words: string;
  /** `name`: to the name of the test. */
  act: 'finish' | 'answer' | 'open' | 'name' | null;
  fix?: { words: string; fix: Fix };
}
export interface CheckList {
  /** Questions a pupil gets, and their points together. */
  ready: number;
  points: number;
  asked: number;
  unseen: CheckRow[];
  look: CheckRow[];
}

/** A hint in the words of the sheet, or null: said another way there, or no problem of the sheet's. */
function said(hint: Hint, item: TestItem | undefined, state: SheetState, exam: boolean): Pick<CheckRow, 'words' | 'act' | 'fix'> | null {
  const { check } = sheetWords(exam);
  const [kind, , later] = hint.id.split(':');
  const fixed = (words: string, label: string): Pick<CheckRow, 'words' | 'act' | 'fix'> => ({ words, act: 'open', ...(hint.fix ? { fix: { words: label, fix: hint.fix } } : {}) });
  const { times = 0, of = 0, letter = '', other = 0, forms = [] } = hint.about ?? {};
  const block = state.doc.blocks.find((one) => one.id === hint.blockId);
  switch (kind) {
    case 'kind': return item?.kind === 'multiple' ? fixed(check.oneOfMany, check.oneOfManyFix) : fixed(check.manyOfOne, check.manyOfOneFix);
    case 'same_option': return fixed(check.same(item?.options[Number(later)] ?? ''), check.sameFix);
    case 'order': return fixed(check.allOf, check.allOfFix);
    case 'true_false': return fixed(check.mixed(item?.options[0] ?? '', item?.options[1] ?? ''), check.allOfFix);
    case 'short_number': {
      const is = item?.answers[0]?.trim() ?? '';
      return forms.length ? fixed(check.comma(is, forms.join('», «')), forms.length > 1 ? check.commaFixAll : check.commaFix) : { words: check.inWords(is), act: 'open' };
    }
    case 'repeat': return hint.fix ? fixed(check.twin(other), check.twinFix) : { words: check.twinWords(other), act: 'open' };
    case 'empty_page': return fixed(check.page(block?.type === 'page' ? block.title : ''), check.pageFix);
    case 'unfinished': return fixed(block?.type === 'video' ? check.noVideo : check.noPicture, check.emptyFix);
    case 'longest': return { words: check.longest(times, of), act: null };
    case 'letter': return { words: check.letter(times, of, letter), act: null };
    case 'title': return { words: state.doc.title.trim() ? check.roughTitle(state.doc.title.trim()) : check.noTitle, act: 'name' };
    // The cover that stands in the head has the name of the test: it was said above.
    case 'cover_title': return block?.type === 'cover' && headOf(state.doc).cover?.id !== block.id ? { words: check.coverTitle(block.title.trim()), act: 'open' } : null;
    case 'contrast': return fixed(check.light, check.lightFix);
    // no_stem, no_key, draft and sample are what a question lacks (SheetQuestion.lack); no_keyed is the line at the top.
    default: return null;
  }
}

export function checkList(data: Pick<SheetData, 'get' | 'written'>): CheckList {
  const [state, written] = [data.get(), data.written()];
  const { exam, numbers, questions } = state;
  const items = new Map(written.items.map((item) => [item.id, item]));
  const row = (id: string, more: Omit<CheckRow, 'id' | 'n' | 'key'>): CheckRow => ({ key: `${more.act} ${id}`, id, n: numbers.get(id) ?? null, ...more });
  const unseen: CheckRow[] = [];
  const held: CheckRow[] = [];
  const behind: CheckRow[] = [];
  let [ready, points] = [0, 0];
  for (const question of questions.values()) {
    const waits = waitsFor(question.hold);
    if (waits) held.push(row(question.id, { words: waitWords(waits), act: 'answer' }));
    if (!question.lack || question.behind) { ready += 1; points += question.points; }
    if (!question.lack) continue;
    // A question met before is still seen, in its last complete words.
    (question.behind ? behind : unseen).push(row(question.id, { words: lackWords(question.lack, exam), act: 'finish' }));
  }
  const hints = checkTest(written.doc, written.items).flatMap((hint): CheckRow[] => {
    if (hint.blockId && questions.get(hint.blockId)?.lack) return [];
    const words = said(hint, hint.itemId ? items.get(hint.itemId) : undefined, state, exam);
    return words ? [{ key: hint.id, id: hint.blockId ?? null, n: hint.blockId ? numbers.get(hint.blockId) ?? null : null, ...words }] : [];
  });
  return { ready, points, asked: questions.size, unseen, look: [...held, ...behind, ...hints] };
}
/** The number beside «Проверить тест»: everything the list would show. */
export const checkCount = (list: CheckList): number => list.unseen.length + list.look.length;

/** The table of answers: the ones a pupil is checked by now, so a new answer that waits for a yes is not here yet. */
export function answerRows(data: Pick<SheetData, 'seen' | 'get'>, most: number): Array<{ id: string; n: number; words: string }> {
  const { doc, items } = data.seen();
  const { numbers } = data.get();
  return doc.blocks.filter((block) => block.type === 'question').slice(0, most).map((block, at) => ({ id: block.id, n: numbers.get(block.id) ?? at + 1, words: keyLine(sheetDraft(items[at])) }));
}
