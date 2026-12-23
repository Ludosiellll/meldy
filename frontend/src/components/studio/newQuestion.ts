import { DRAFT_WORDS } from '../../lib/studio/sampleWords';
import { emptyDraft, inputOf, switchKind, type Draft } from '../containers/keys/editorModel';
import type { ItemInput } from '../../types/container';
import { BUILD } from '../test/copyTest';
import type { QuestionType } from './copyStudio';

/**
 * A question new from the palette (spec §47.6): the row comes first (container_items_add takes only a valid one: a
 * stem, 2–8 options, a short answer's form), then its block. It starts with the palette's words (lib/studio/
 * sampleWords.ts — «Проверка теста» says while they stay) and no key. The database cannot keep a short answer, a number,
 * pairs or gaps without one: theirs is a sample too, and the row says so (key_source 'none') until the author's own.
 */
export function draftOf(type: QuestionType): Draft {
  const option = (text: string) => ({ text, pictures: [] as string[] });
  const base = emptyDraft();
  switch (type) {
    case 'short':
      return { ...base, stem: DRAFT_WORDS.stem, short: true, options: [], forms: DRAFT_WORDS.form };
    case 'truefalse':
      return { ...base, stem: DRAFT_WORDS.statement, options: [option(BUILD.trueWord), option(BUILD.falseWord)], keepOrder: true };
    case 'multiple':
      return { ...base, stem: DRAFT_WORDS.stem, options: [1, 2, 3, 4].map((n) => option(DRAFT_WORDS.option(n))), multiple: true };
    case 'single':
      return { ...base, stem: DRAFT_WORDS.stem, options: [1, 2, 3, 4].map((n) => option(DRAFT_WORDS.option(n))) };
    // release 48: each new kind starts with a key the database takes, in the palette's words
    case 'number':
      return { ...switchKind({ ...base, stem: DRAFT_WORDS.stem }, 'number'), numbers: DRAFT_WORDS.number };
    case 'order':
      return { ...switchKind({ ...base, stem: DRAFT_WORDS.stem }, 'order'), options: [1, 2, 3].map((n) => option(DRAFT_WORDS.option(n))) };
    case 'match':
      return {
        ...switchKind({ ...base, stem: DRAFT_WORDS.stem }, 'match'),
        options: [1, 2].map((n) => option(DRAFT_WORDS.option(n))),
        rights: [1, 2].map(DRAFT_WORDS.right),
      };
    case 'cloze':
      return { ...switchKind({ ...base, stem: `${DRAFT_WORDS.stem} ___` }, 'cloze'), gaps: [DRAFT_WORDS.form] };
    case 'essay':
      return switchKind({ ...base, stem: DRAFT_WORDS.stem }, 'essay');
  }
}

/** The row of a new question for container_items_add (its number comes from buildModel.numbered). */
export function draftInput(type: QuestionType, ref: string): ItemInput {
  return { ...inputOf(draftOf(type), '', ref), key_source: 'none' };
}
