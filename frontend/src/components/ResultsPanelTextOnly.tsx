import { useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import type { AnalysisResults, CoreSectionName, Flashcard, GroundingInfo, SectionStates, SummaryInfo } from '../types';
import { syncFlashcards } from '../api/flashcards';
import { notifyAIUsageChanged } from '../api/limits';
import { StreamError } from '../api/sseStream';
import { useAuth } from '../hooks/useAuth';
import { useEnergyConfirm } from '../hooks/useEnergyConfirm';
import type { RecognizedSource } from '../lib/lectureFormats';
import { AI_COSTS } from '../lib/plans';
import { supabase } from '../lib/supabase';
import { parseSections } from '../utils/analysisSections';
import { checkJob, runJob, useJobStatus } from './conversation/jobs';
import { ConversationError, loadMaterialSnapshot, NOT_OWNER_MESSAGE } from './conversation/persistence';
import { pluralRu } from './conversation/visuals';
import { requestSection, sectionErrorMessage } from './ResultsPanelRequest';

/**
 * A lecture saved as text only (summary_json.text_only: added while making an exam). It was a dead end: one line and no
 * text. Now its text can be read here, and «Сделать конспект и карточки» builds the sections from the saved text in this
 * same lecture, so the exams checked against it keep their match (they are tied to its id and its text, both untouched).
 *
 * The server takes AI_COSTS.analysisSection for each section it really gives (main.py analyze_section) and gives it
 * back when the section fails: there is no analysis here to repair, so nothing is free.
 */

/** What «Сделать конспект и карточки» asks for; the test is offered afterwards (ResultsPanel MissingSection). */
const MADE: readonly CoreSectionName[] = ['summarizer', 'flashcards'];
export const MAKE_COST = AI_COSTS.analysisSection * MADE.length;

/** The analysis refuses a shorter text too (backend main.py LECTURE_MIN_CHARS, letters and digits). */
const MIN_LETTERS = 200;
/** A long text opens folded: about a screen of it, then «Показать весь текст». */
const FOLD_CHARS = 1600;

export const NO_NOTES_LINE = 'У этой лекции пока только текст, конспекта и карточек нет.';
const MAKE_FAILED = 'Не удалось сделать конспект и карточки. Лекция осталась прежней. Попробуйте ещё раз.';
const SAVE_FAILED = 'Конспект и карточки готовы, но сохранить их не удалось. Попробуйте ещё раз: повтор лимит не тратит.';

interface MadeSection {
  result: Record<string, unknown>;
  grounding?: GroundingInfo;
}

/** Sections the server gave (and charged) that could not be saved: «ещё раз» saves them without asking again. */
const unsaved = new Map<string, Map<CoreSectionName, MadeSection>>();
/** The panel of a lecture that is on screen now: a run started before it opened is shown in it. */
const receivers = new Map<string, (made: AnalysisResults, sections: CoreSectionName[]) => void>();

export function resetTextOnlyForTests() {
  unsaved.clear();
  receivers.clear();
}

/**
 * The text as paragraphs. A line is a paragraph (a DOCX, a TXT); a line of a PDF that breaks off in the middle of a
 * sentence is joined to the next one.
 */
export function lectureParagraphs(text: string): string[] {
  const out: string[] = [];
  let open = false;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    if (open && /^[а-яёa-z]/.test(line) && !/[.!?:;…]$/.test(out[out.length - 1])) {
      out[out.length - 1] = `${out[out.length - 1]} ${line}`;
    } else {
      out.push(line);
    }
    open = true;
  }
  return out;
}

/** How many paragraphs the folded text shows: whole ones, up to FOLD_CHARS; all of them when little would be hidden. */
export function foldAt(paragraphs: readonly string[], limit = FOLD_CHARS): number {
  let used = 0;
  let shown = 0;
  while (shown < paragraphs.length && (shown === 0 || used + paragraphs[shown].length <= limit)) {
    used += paragraphs[shown].length;
    shown += 1;
  }
  const rest = paragraphs.slice(shown).reduce((sum, paragraph) => sum + paragraph.length, 0);
  return rest <= limit / 2 ? paragraphs.length : shown;
}

function failedState(error: unknown): SectionStates[CoreSectionName] {
  if (error instanceof StreamError && error.code === 'ai_limit') return { status: 'failed', message: 'на сегодня не хватило лимита ИИ' };
  if (error instanceof StreamError && error.code === 'ai_busy') return { status: 'busy' };
  if (error instanceof StreamError && error.code === 'ai_timeout') return { status: 'timeout' };
  return { status: 'failed' };
}

/** The new sections and text_only: false in one write: the flag goes only with a section that was saved. */
async function saveSections(materialId: string, made: ReadonlyMap<CoreSectionName, MadeSection>, states: SectionStates) {
  const fresh = await loadMaterialSnapshot(materialId);
  const sections: SectionStates = { ...(parseSections(fresh.summaryJson.sections) ?? {}), ...states };
  const summary: Record<string, unknown> = { ...fresh.summaryJson, sections, text_only: false };
  delete summary._startTab;
  const notes = made.get('summarizer')?.result;
  if (notes) {
    summary.content = typeof notes.content === 'string' ? notes.content : '';
    summary.terms = Array.isArray(notes.terms) ? notes.terms : [];
    summary.source_ids = Array.isArray(notes.source_ids) ? notes.source_ids : [];
  }
  const grounding = [...made.values()].find((item) => item.grounding)?.grounding;
  if (!summary.grounding && grounding) summary.grounding = grounding;
  const cards = made.get('flashcards')?.result;
  const { data, error } = await supabase
    .from('materials')
    .update({ summary_json: summary, ...(cards ? { flashcards_json: cards } : {}) })
    .eq('id', materialId)
    .select('id');
  if (error) throw new Error('not saved');
  if (Array.isArray(data) && data.length === 0) throw new ConversationError(NOT_OWNER_MESSAGE);
  const results: AnalysisResults = {
    summarizer: summary as unknown as SummaryInfo,
    flashcards: (cards ?? { flashcards: [] }) as unknown as AnalysisResults['flashcards'],
    quiz: { quiz: [] },
    sections,
    text_only: false,
    ...(summary.grounding ? { grounding: summary.grounding as GroundingInfo } : {}),
  };
  return results;
}

export default function ResultsPanelTextOnly({
  materialId,
  text,
  canEdit,
  recognized,
  onMade,
}: {
  materialId?: string;
  text: string;
  /** The author: only they see the text (a shared link never shows it) and can make the notes. */
  canEdit: boolean;
  recognized?: RecognizedSource;
  /** The sections were saved in the lecture: the page shows them. */
  onMade: (made: AnalysisResults, sections: CoreSectionName[]) => void;
}) {
  const { user } = useAuth();
  const { verifyEnergy } = useEnergyConfirm();
  const job = useJobStatus('sections', materialId);
  const working = job.state === 'working';
  const costId = useId();
  const paragraphs = useMemo(() => lectureParagraphs(text), [text]);
  const fold = useMemo(() => foldAt(paragraphs), [paragraphs]);
  const [whole, setWhole] = useState(false);
  const letters = useMemo(() => (text.match(/[\p{L}\p{N}]/gu) ?? []).length, [text]);

  const onMadeRef = useRef(onMade);
  onMadeRef.current = onMade;
  useEffect(() => {
    if (!materialId) return undefined;
    const receive = (made: AnalysisResults, sections: CoreSectionName[]) => onMadeRef.current(made, sections);
    receivers.set(materialId, receive);
    return () => {
      if (receivers.get(materialId) === receive) receivers.delete(materialId);
    };
  }, [materialId]);

  const make = () => {
    if (!materialId || !canEdit) return;
    const id = materialId;
    const userId = user?.id;
    void runJob(
      'sections',
      id,
      async (begin, signal) => {
        const made = unsaved.get(id) ?? new Map<CoreSectionName, MadeSection>();
        const wanted = MADE.filter((section) => !made.has(section));
        const cost = AI_COSTS.analysisSection * wanted.length;
        if (userId && !(await verifyEnergy(userId, cost, 'Создание конспекта и карточек'))) return;
        checkJob(signal);
        begin();
        const states: SectionStates = {};
        let failure: unknown = null;
        await Promise.all(
          wanted.map(async (section) => {
            try {
              made.set(section, await requestSection(section, text, id, undefined, recognized, signal));
              unsaved.set(id, made);
              notifyAIUsageChanged();
            } catch (error) {
              failure = failure ?? error;
              states[section] = failedState(error);
            }
          }),
        );
        checkJob(signal);
        if (made.size === 0) throw new ConversationError(`${sectionErrorMessage(failure)} Лекция осталась прежней.`);
        for (const section of made.keys()) states[section] = { status: 'ok' };
        let results: AnalysisResults;
        try {
          results = await saveSections(id, made, states);
        } catch (error) {
          throw error instanceof ConversationError && error.message === NOT_OWNER_MESSAGE ? error : new ConversationError(SAVE_FAILED);
        }
        unsaved.delete(id);
        const sections = MADE.filter((section) => made.has(section));
        (receivers.get(id) ?? onMadeRef.current)(results, sections);
        toast.success(sections.length === 2 ? 'Конспект и карточки готовы' : sections[0] === 'summarizer' ? 'Конспект готов' : 'Карточки готовы');
        if (userId && made.has('flashcards')) {
          const cards = (results.flashcards?.flashcards ?? []) as Flashcard[];
          // «Прогресс» offers to add the cards that did not reach the review (its «Что подтянуть»).
          await syncFlashcards(userId, id, cards).catch((error) => {
            console.error('Adding the new cards to the review failed', error);
            toast.error('Карточки не добавлены в повторение. Добавьте их на странице «Прогресс».');
          });
        }
      },
      MAKE_FAILED,
    );
  };

  if (!canEdit) return <p className="rp-text-only">{NO_NOTES_LINE}</p>;

  const enough = letters >= MIN_LETTERS;
  const shown = whole ? paragraphs : paragraphs.slice(0, fold);
  return (
    <div className="rp-plain">
      <section className="rp-make" aria-label="Конспект и карточки">
        <p className="rp-make-t">{NO_NOTES_LINE}</p>
        {paragraphs.length === 0 ? null : enough ? (
          <>
            <button type="button" className="sf-primary" onClick={make} disabled={working || !materialId} aria-busy={working || undefined} aria-describedby={costId}>
              {working ? 'Делаем конспект и карточки…' : 'Сделать конспект и карточки'}
            </button>
            <p id={costId} className="rp-make-cost" role={working ? 'status' : undefined}>
              {working
                ? 'Обычно хватает минуты. Не закрывайте вкладку.'
                : `Расходует ${MAKE_COST}\u00a0${pluralRu(MAKE_COST, ['единицу', 'единицы', 'единиц'])} дневного лимита ИИ.`}
            </p>
            {job.state === 'error' ? (
              <p role="alert" className="rp-make-err">
                {job.message}
              </p>
            ) : null}
          </>
        ) : (
          <p className="rp-make-cost">Для конспекта текста слишком мало.</p>
        )}
      </section>
      {paragraphs.length > 0 ? (
        <section className="rp-source" aria-labelledby="rp-source-h">
          <h2 id="rp-source-h">Текст лекции</h2>
          <div className="rp-source-text" data-folded={!whole && fold < paragraphs.length ? '' : undefined}>
            {shown.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          {fold < paragraphs.length ? (
            <button type="button" className="sf-secondary rp-source-more" aria-expanded={whole} onClick={() => setWhole((open) => !open)}>
              {whole ? 'Свернуть текст' : 'Показать весь текст'}
            </button>
          ) : null}
        </section>
      ) : (
        <p className="rp-make-cost">Текст этой лекции не сохранился.</p>
      )}
    </div>
  );
}
