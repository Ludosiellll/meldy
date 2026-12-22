/**
 * «Ещё настройки» of a «Контрольная» folded (QuizSetupPage): what its settings say now, in short words for one plain
 * line, and which of them are not as usual. What differs comes first in the line, then what a teacher would ask about
 * anyway (who writes, the attempts, the order, the pass mark, the protection). A quiz has two usual starts: the form's
 * own (defaultSettings: each student's own set, shuffled) and a whole test sent by its link (allQuestions: one set in the
 * test's order), so neither counts as a change.
 */
import { dateWords, MAX_ITEMS } from '../../lib/quizzes/quizModel';
import type { QuizSettings } from '../../types/quiz';
import { QA_FOLDED } from './copyAuthor';
import { whoOf } from './setupModel';

export interface FoldedFact {
  text: string;
  /** Not as a new quiz starts. */
  differs: boolean;
}

export interface FoldedContext {
  /** A test's quiz (containers.kind 'test'): its members are the test's. */
  ofTest: boolean;
  /** Keyed questions of the ticked subjects. */
  pool: number;
  /** The subjects and the count are folded too (`?all=1`): the keyed questions of every subject; null: they are in view. */
  total: number | null;
  /** «Открыта с» is a date. */
  opensAt: boolean;
}

/** The usual start this quiz has: the whole test (one set, in order), or each student's own shuffled set. */
export function usualOrder(settings: Pick<QuizSettings, 'same_set' | 'shuffle_items'>): Pick<QuizSettings, 'same_set' | 'shuffle_items'> {
  return settings.same_set && !settings.shuffle_items ? { same_set: true, shuffle_items: false } : { same_set: false, shuffle_items: true };
}

export function foldedFacts(form: QuizSettings, usual: Pick<QuizSettings, 'same_set' | 'shuffle_items'>, context: FoldedContext): FoldedFact[] {
  const facts: FoldedFact[] = [];
  const say = (text: string, differs: boolean) => facts.push({ text, differs });
  const who = whoOf(form);
  const protection = form.protection ?? 'off';
  const design = form.design === true;

  say(QA_FOLDED.who(who, context.ofTest), who !== 'guests');
  say(QA_FOLDED.attempts(form.attempts), form.attempts !== 1);
  if (form.attempts !== 1 && form.grading === 'last') say(QA_FOLDED.gradingLast, true);
  if (context.opensAt && form.opens_at) say(QA_FOLDED.opens(dateWords(form.opens_at).replace(',', ' в')), true);
  if (!form.allow_back) say(QA_FOLDED.noBack, true);
  // «Как в студии»: the page decides the questions, their order and the look.
  if (!design) {
    if (context.total !== null && form.item_count > 0) {
      say(QA_FOLDED.count(form.item_count, context.total), form.item_count !== Math.min(context.total, MAX_ITEMS));
    }
    // One set or each their own: the same thing when every question is taken.
    if (form.item_count < context.pool) {
      const differs = form.same_set !== usual.same_set;
      say(form.same_set ? QA_FOLDED.setSame : QA_FOLDED.setOwn, differs);
    }
    say(form.shuffle_items ? QA_FOLDED.orderShuffle : QA_FOLDED.orderFile, form.shuffle_items !== usual.shuffle_items);
  }
  if (!form.shuffle_options) say(QA_FOLDED.optionsFile, true);
  say(QA_FOLDED.pass(form.pass_percent), form.pass_percent !== null);
  if (form.offer_practice) say(QA_FOLDED.practice, true);
  say(QA_FOLDED.protection(protection), protection !== 'off');
  if (!design) {
    if (form.cover_path) say(QA_FOLDED.cover, true);
    if (form.accent !== 'blue') say(QA_FOLDED.accent(form.accent), true);
  }
  return [...facts.filter((fact) => fact.differs), ...facts.filter((fact) => !fact.differs)];
}

/** The facts as one line: «3 попытки, проходной балл 60 %, без входа, …», its first letter a capital. */
export function foldedLine(facts: readonly FoldedFact[]): string {
  const line = facts.map((fact) => fact.text).join(', ');
  return line ? `${line[0].toUpperCase()}${line.slice(1)}.` : '';
}
