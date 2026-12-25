/**
 * What «Вопросы и ключи» and «Ключ неверный?» say when a question that has people is changed or deleted. The sentences
 * and the buttons are the new constructor's (studio/copySheet.ts ruleWords, konstr/server.md §6); here is only what
 * these pages need of their own: a question is named by its number in the file, and nothing brings a deleted one back.
 */
import type { TestItem } from '../../../types/container';
import type { ItemPeople } from '../../../types/itemRule';
import { count, keyLine, RULE, ruleWords, tie, type RuleWords } from '../../studio/copySheet';
import { sheetDraft, sheetKind } from '../../../lib/studio/sheetModel';
import { plural } from '../copyImport';
import type { RuleHold } from './sendChange';

const NOBODY: ItemPeople = { shown: 0, answered: 0, writing: 0, members: 0 };
const PUT_BACK = 'Вернуть как было';

/** What a change waits for, or why it is not possible. */
export function holdWords(hold: RuleHold, item: TestItem, exam: boolean): RuleWords {
  if (hold.status === 'ask') {
    const said = ruleWords(hold, sheetKind(sheetDraft(item)), 0, exam);
    // The first right answer of a question: there is no former one to go back to.
    return hold.what === 'key' && item.correct.length + item.answers.length === 0 ? { ...said, no: PUT_BACK } : said;
  }
  if (hold.what !== 'no_key') return ruleWords({ ...hold, what: hold.what }, sheetKind(sheetDraft(item)), 0, exam);
  const who = (n: number) => (exam ? count(n, 'участник', 'участника', 'участников') : count(n, 'ученик', 'ученика', 'учеников'));
  const met = hold.writing
    ? `Сейчас ${exam ? 'экзамен' : 'тест'} ${plural(hold.writing, 'пишет', 'пишут', 'пишут')} ${who(hold.writing)}.`
    : hold.answered
      ? `На вопрос уже ${plural(hold.answered, 'ответил', 'ответили', 'ответили')} ${who(hold.answered)}.`
      : `Вопрос был в работах, которые ${plural(hold.shown, 'сдал', 'сдали', 'сдали')} ${who(hold.shown)}.`;
  return { text: tie(`${met} Без верного ответа его не сохранить.`) };
}

/** Before a question is deleted. `people`: null — nobody has met it; `ask`: a yes is enough. */
export function deleteWords(no: string, people: ItemPeople | null, exam: boolean): RuleWords & { ask: boolean } {
  if (!people) return { ask: true, text: tie(`Удалить № ${no}? На него ещё никто не отвечал.`), yes: 'Удалить', no: 'Оставить' };
  if (people.writing > 0) return { ask: false, ...ruleWords({ status: 'closed', what: 'delete', chosen: 0, ...people }, 'single', 0, exam) };
  const said = ruleWords({ status: 'ask', what: 'delete', ...NOBODY, ...people }, 'single', 0, exam);
  return { ask: true, ...said, text: tie(said.text.replace(/^Удалить вопрос\s0\?/, `Удалить № ${no}?`).replace(/\sКнопка «Вернуть».*$/, '')) };
}

/** Which options came back to their places: on a small screen the box stands far under them. */
export const backWords = (options: readonly string[]): string => `Вернули на место: ${options.join('; ')}`;

/** «Там: …»: the question as the other tab left it, with its right answer in words. */
export function thereWords(theirs: TestItem): string {
  const draft = sheetDraft(theirs);
  const right = theirs.kind === 'single' || theirs.kind === 'multiple' ? theirs.correct.map((at) => theirs.options[at]).join('; ') : keyLine(draft);
  const stem = theirs.stem.trim();
  if (!right) return RULE.there(stem);
  return RULE.there(`${stem}${/[.?!…:]$/.test(stem) || !stem ? '' : '.'} Ответ: ${right}`);
}

export const RECOUNTED = `${RULE.recounted}.`;
export const SAVED = `Сохранено. ${RECOUNTED}`;
export const KEY_CHANGED = `Ключ изменён. ${RECOUNTED}`;
/** Why the AI's right answer was not written: the author decides on the question's own card. */
export const AI_WAITS = 'нужно ваше решение';
export const AI_CHANGED = 'вопрос поменяли в другой вкладке';
