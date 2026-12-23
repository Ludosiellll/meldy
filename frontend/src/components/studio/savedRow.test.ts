import { describe, expect, it } from 'vitest';
import type { TestItem } from '../../types/container';
import { draftOf, patchOf, switchKind, type Draft } from '../containers/keys/editorModel';
import { EVERY_KIND } from '../containers/testkit/kinds';
import { patchedRow } from './useStudio';

/* A question is «saved» when its editor finds nothing left to send (patchOf is null): so the row kept after a save must
   hold every field the save sent. A number's tolerance and unit were left out, and it stayed «не сохранён» for ever. */

/** Every field of the editor changed, for the kind it is. */
function retyped(draft: Draft): Draft {
  return {
    ...draft,
    stem: `${draft.stem} Ещё раз.`,
    stemPictures: [],
    code: !draft.code,
    keepOrder: !draft.keepOrder,
    explanation: 'Другое пояснение.',
    points: '7',
    options: draft.options.map((option, at) => ({ text: `${option.text} — ${at}`, pictures: [] })),
    correct: draft.correct.length > 0 ? [0] : [],
    forms: draft.short ? 'Лион; Lyon' : draft.forms,
    numbers: draft.kind === 'number' ? '3,14' : draft.numbers,
    tolerance: draft.kind === 'number' ? '0,5' : draft.tolerance,
    unit: draft.kind === 'number' ? 'см' : draft.unit,
    rights: draft.rights?.map((right) => `${right}!`),
    extras: draft.kind === 'match' ? ['Мадрид'] : draft.extras,
    gaps: draft.gaps?.map((gap) => `${gap}; ещё`),
    materialIds: draft.kind === 'essay' ? [] : draft.materialIds,
    partial: !draft.partial,
  };
}

/** The row after a save of this draft, as the studio keeps it. */
function after(row: TestItem, draft: Draft): TestItem {
  const patch = patchOf(row, draft);
  expect(patch).not.toBeNull();
  return { ...row, ...patchedRow(patch ?? {}, row.rev + 1) };
}

describe('the row the studio keeps after a save', () => {
  it.each(Object.entries(EVERY_KIND))('%s: with every field changed there is nothing left to send', (_, row) => {
    const draft = retyped(draftOf(row));
    expect(patchOf(after(row, draft), draft)).toBeNull();
  });

  it.each([
    ['tolerance', '0,3'],
    ['tolerance', ''],
    ['unit', 'км'],
    ['unit', ''],
  ])('a number whose %s alone became «%s»', (field, value) => {
    const row = EVERY_KIND.number;
    const draft = { ...draftOf(row), [field]: value };
    const saved = after(row, draft);
    expect(patchOf(saved, draft)).toBeNull();
    expect(draftOf(saved)).toEqual(draft);
  });

  it('another kind: what the old kind alone could have is gone, as container_item_update leaves it', () => {
    const number = EVERY_KIND.number;
    const short = after(number, { ...switchKind(draftOf(number), 'short'), forms: 'девять' });
    expect(short).toMatchObject({ kind: 'short', tolerance: null, unit: null });
    const cloze = EVERY_KIND.cloze;
    const single = after(cloze, { ...switchKind(draftOf(cloze), 'choice'), options: ['Да', 'Нет'].map((text) => ({ text, pictures: [] })), correct: [0] });
    expect(single).toMatchObject({ kind: 'single', partial: false });
    const essay = EVERY_KIND.essay;
    expect(after(essay, { ...switchKind(draftOf(essay), 'number'), numbers: '5' }).material_ids).toEqual([]);
  });
});
