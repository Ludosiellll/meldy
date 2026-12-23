import { PARTIAL_KINDS, type ItemInput, type TestItem } from '../../../types/container';
import { gapCount } from '../../../lib/kinds/cloze';
import { item } from './fixtures';

/**
 * One question of each kind the studio makes, every field it can have filled in, and container_items_add's own rules
 * (20261107090700_item_points.sql): a copy of any of them must be the same question, and one the database takes.
 */

const LECTURE = 'eeeeeeee-ffff-4000-8111-222222222222';
const common = { key_source: 'manual' as const, topic: 2, points: 3, explanation: 'Потому что так сказано в учебнике.', code: true, keep_order: true, flags: ['ai_key'], images: { stem: ['c-1/a.png'], options: [] } };
const pictures = (n: number) => ({ stem: ['c-1/a.png'], options: Array.from({ length: n }, (_, at) => (at === 0 ? ['c-1/b.png'] : [])) });

export const EVERY_KIND: Readonly<Record<string, TestItem>> = {
  single: item({ ...common, id: 'k-1', kind: 'single', stem: 'Сколько будет 2 + 2?', options: ['3', '4'], correct: [1], images: pictures(2) }),
  multiple: item({ ...common, id: 'k-2', kind: 'multiple', stem: 'Какие числа чётные?', options: ['2', '3', '4'], correct: [0, 2], partial: true, images: pictures(3) }),
  truefalse: item({ ...common, id: 'k-3', kind: 'single', stem: 'Земля круглая', options: ['Верно', 'Неверно'], correct: [0], images: pictures(2) }),
  short: item({ ...common, id: 'k-4', kind: 'short', stem: 'Столица Франции', options: [], correct: [], answers: ['Париж', 'Paris'] }),
  number: item({ ...common, id: 'k-5', kind: 'number', stem: 'Ускорение свободного падения', options: [], correct: [], answers: ['9.8', '10'], tolerance: 0.1, unit: 'м/с²' }),
  order: item({ ...common, id: 'k-6', kind: 'order', stem: 'Расставьте по порядку', options: ['Раз', 'Два', 'Три'], correct: [0, 1, 2], partial: true }),
  match: item({ ...common, id: 'k-7', kind: 'match', stem: 'Соедините', options: ['Франция', 'Италия'], correct: [], answers: ['Париж', 'Рим', 'Берлин'], partial: true }),
  cloze: item({ ...common, id: 'k-8', kind: 'cloze', stem: 'Столица Франции — ___, Италии — ___.', options: [], correct: [], answers: ['Париж\nParis', 'Рим'], partial: true }),
  essay: item({ ...common, id: 'k-9', kind: 'essay', key_source: 'none', stem: 'Расскажите о реформах', options: [], correct: [], answers: [], material_ids: [LECTURE] }),
};

/** What container_items_add finds wrong with a question (the server's words), or null: the rules of a kind's key. */
export function refusedItem(input: ItemInput): string | null {
  const kind = input.kind ?? 'single';
  const answers = input.answers ?? [];
  const noOptions = ['short', 'number', 'cloze', 'essay'].includes(kind);
  if (noOptions ? input.options.length > 0 : input.options.length < 2 || input.options.length > 8) return 'options';
  if ((noOptions || kind === 'match') && input.correct.length > 0) return 'correct';
  if (['short', 'number', 'cloze', 'match'].includes(kind)) {
    if (answers.length === 0 || answers.some((text) => !text.trim())) return 'answers';
    if (kind === 'cloze' && gapCount(input.stem) !== answers.length) return 'answers';
    if (kind === 'match' && answers.length < input.options.length) return 'answers';
  } else if (answers.length > 0) return 'answers';
  if (kind !== 'number' && input.tolerance !== undefined && input.tolerance !== null) return 'tolerance';
  if (kind !== 'number' && input.unit) return 'unit';
  if (input.partial && !PARTIAL_KINDS.includes(kind)) return 'partial';
  if (kind !== 'essay' && (input.material_ids?.length ?? 0) > 0) return 'material_ids';
  return null;
}
