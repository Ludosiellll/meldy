import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { closeQuiz, createQuiz, deleteQuiz, updateQuiz } from '../../api/quizzes';
import { isOffline } from '../../api/containers';
import { liveGameOpen } from '../test/gameEntry';
import { DEFAULT_TITLE } from '../../lib/studio/doc';
import { MAX_ITEMS } from '../../lib/quizzes/quizModel';
import { track } from '../../lib/telemetry';
import { clearDraftValue, readDraftValue, writeDraftValue } from '../../lib/urlState';
import type { Uuid } from '../../types/container';
import type { QuizListRow, QuizSettings } from '../../types/quiz';
import type { SheetData } from '../../types/sheet';
import { errorText } from '../containers/copyImport';
import { QA_ERRORS } from '../quiz/copyAuthor';
import { lackAct } from '../studio/copySheet';
import { CheckBody } from '../studio/frame/CheckDialog';
import type { CheckRow } from '../studio/frame/checkList';
import { Dialog } from '../studio/frame/Dialog';
import { useSheet } from '../studio/kit/useSheet';
import { sendWords, type SendWords } from './copySend';
import { Game } from './Game';
import { Links, type LinkAct } from './Links';
import { Rows } from './Rows';
import { formOf, newForm, patchesOf, poolOf, problemOf, toSend, withLook, type Pool, type SendForm } from './sendModel';
import { useLinks } from './useLinks';
import './send.css';

interface SendPageProps {
  data: SheetData;
  /** To a question, the name of the test, the question that waits for an answer. */
  onGo: (row: CheckRow) => void;
  /** To the questions, when there is none to go to. */
  onWrite: () => void;
}
type Ask = { act: 'close' | 'remove'; row: QuizListRow };

/**
 * /exams/c/:id/send, a tab of the constructor: the links of the test with one of them opened, or the settings of a new
 * one (at once, while there is none), or of one that is out, or the game in class. Which of them, the address says:
 * ?link=, ?new=1, ?edit=, ?game=1. Beside it stands what the pupils will get.
 */
export default function SendPage({ data, onGo, onWrite }: SendPageProps) {
  const exam = useSheet(data, (now) => now.exam);
  const testId = useSheet(data, (now) => now.testId);
  const words = sendWords(exam);
  const [search, setSearch] = useSearchParams();
  const links = useLinks(testId);
  const [fresh, setFresh] = useState<Uuid | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const { rows } = links;

  const go = (query: Record<string, string>, replace = false) => setSearch(query, { replace });
  const editing = rows?.find((row) => row.id === search.get('edit')) ?? null;
  const asked = search.get('link') ?? search.get('edit');
  const missing = rows !== null && asked !== null && !rows.some((row) => row.id === asked);
  const now = rows?.find((row) => row.id === search.get('link')) ?? rows?.[0] ?? null;
  const playing = liveGameOpen();
  const game = playing && search.get('game') === '1';
  const making = rows !== null && !editing && (rows.length === 0 || search.get('new') === '1');
  const view = game ? 'game' : editing ? 'edit' : making ? 'new' : 'links';

  // The screen says what it is: the heading is read when it opens and each time it becomes another one.
  const heading = useRef<HTMLHeadingElement>(null);
  const copies = fresh !== null && fresh === now?.id;
  useEffect(() => { if (view !== 'game' && !copies) heading.current?.focus({ preventScroll: true }); }, [view, copies]);

  const act = (what: LinkAct, row: QuizListRow) => {
    if (what === 'settings') go({ edit: row.id });
    else setAsk({ act: what, row });
  };
  const back = (id?: Uuid) => go(id ? { link: id } : {}, true);

  const title = view === 'edit' ? words.edit.title : view === 'new' && rows?.length ? words.another : words.title;
  return (
    <div className="sn">
      <div className="sn-in">
        <section className="sn-card">
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          {!playing || view === 'edit' || (view === 'new' && rows?.length) ? null : (
            <div className="sh-few" role="group" aria-label={words.waysLabel}>
              {(['link', 'game'] as const).map((way) => <button key={way} type="button" data-way={way} aria-pressed={game === (way === 'game')} onClick={() => go(way === 'game' ? { game: '1' } : {}, true)}>{words.ways[way]}</button>)}
            </div>
          )}
          {missing && view !== 'game' ? <p role="status">{words.link.missing}</p> : null}
          {view === 'game' ? <Game data={data} testId={testId} words={words} /> : null}
          {view !== 'game' && !rows ? (links.failed ? <p role="alert">{words.failed} <button type="button" className="sh-link" onClick={links.reload}>{words.again}</button></p> : <p className="sn-note" role="status">{words.loading}</p>) : null}
          {view === 'new' || view === 'edit' ? (
            <Form
              key={editing?.id ?? 'new'} data={data} row={editing} words={words} cancel={rows!.length > 0}
              onGo={onGo} onWrite={onWrite} onCancel={() => back(editing?.id)}
              onDone={(row) => {
                links.put(row);
                if (!editing) setFresh(row.id);
                back(row.id);
                links.reload();
                if (editing) data.tell(words.edit.saved);
              }}
            />
          ) : null}
          {view === 'links' && rows && now ? (
            <>
              <Links testId={testId} rows={rows} words={words} now={now.id} fresh={copies} onOpen={(id) => { setFresh(null); go({ link: id }, true); }} onAct={act} />
              <div>
                <button type="button" className="sh-line" data-another="" onClick={() => go({ new: '1' })}>{words.another}</button>
                <p className="sn-note">{words.anotherNote}</p>
              </div>
            </>
          ) : null}
        </section>
        <aside className="sn-card sn-check" aria-labelledby="sn-before">
          <h2 id="sn-before">{words.before}</h2>
          <CheckBody data={data} onGo={onGo} />
        </aside>
      </div>
      {ask ? (
        <AskDialog
          ask={ask} words={words} onClose={() => setAsk(null)}
          onDone={(row) => {
            setAsk(null);
            if (row) links.put(row);
            else { links.drop(ask.row.id); go({}, true); }
            links.reload();
            data.tell(row ? words.ask.closed : words.ask.removed);
          }}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────── the settings

const isForm = (value: unknown): value is SendForm => {
  const form = value as SendForm | null;
  return typeof form === 'object' && form !== null && typeof form.settings === 'object' && Array.isArray(form.settings?.subject_ids) && ['number', 'string'].includes(typeof form.closes) && (form.opens === 'now' || form.opens === 'at');
};

interface FormProps {
  data: SheetData;
  row: QuizListRow | null;
  words: SendWords;
  cancel: boolean;
  onGo: SendPageProps['onGo'];
  onWrite: () => void;
  onCancel: () => void;
  onDone: (row: Awaited<ReturnType<typeof createQuiz>>) => void;
}
function Form({ data, row, words, cancel, onGo, onWrite, onCancel, onDone }: FormProps) {
  const doc = useSheet(data, (now) => now.doc);
  const questions = useSheet(data, (now) => now.questions);
  const testId = useSheet(data, (now) => now.testId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pool = useMemo(() => poolOf(data.subjects()), [data, doc, questions]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const explained = useMemo(() => data.seen().items.some((item) => Boolean(item.explanation?.trim())), [data, doc, questions]);
  const title = doc.title.trim() || DEFAULT_TITLE;

  // What was chosen and not sent yet outlives a reload of the page.
  const kept = row ? `send-edit:${row.id}` : `send-new:${testId}`;
  const [first] = useState(() => readDraftValue(kept, isForm));
  const [form, setForm] = useState<SendForm>(() => first ?? (row ? formOf(row) : newForm(pool)));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const change = (next: SendForm) => { setForm(next); setSaid(null); writeDraftValue(kept, next); };
  const shown = settled(form, pool, row !== null && (row.started || !form.settings.design));

  const problem = row?.started ? problemOf({ ...shown, settings: { ...shown.settings, design: true } }, pool) : problemOf(shown, pool);
  const lacking = pool.total === 0 && !row?.started;
  const leave = () => { clearDraftValue(kept); onCancel(); };

  const send = async () => {
    setBusy(true);
    setSaid(null);
    try {
      if (row) {
        let after = null;
        for (const patch of patchesOf(row, shown, title)) after = await updateQuiz(row.id, patch);
        clearDraftValue(kept);
        onDone(after ?? row);
        return;
      }
      // The page goes first: the link shows it as the server has it.
      const saved = await data.save();
      if (saved.kind === 'offline') { setSaid(words.problems.offline); return; }
      if (saved.kind === 'stale') { setSaid(words.problems.changed); return; }
      if (saved.kind === 'failed') { setSaid(saved.message); return; }
      const settings = toSend(settled(form, poolOf(data.subjects()), false), title);
      const made = await createQuiz(data.get().testId, settings);
      track('quiz.created', { items: settings.item_count, minutes: settings.time_limit_min ?? 0, attempts: settings.attempts ?? 0 });
      clearDraftValue(kept);
      onDone(made);
    } catch (error) {
      setSaid(isOffline(error) && !row ? words.problems.offline : errorText(error, QA_ERRORS));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sn-form" onSubmit={(event) => { event.preventDefault(); void send(); }} noValidate>
      {row?.started ? <p>{words.edit.locked(row.writing > 0)}</p> : null}
      <Rows
        testId={testId} title={title} words={words} form={shown} row={row} pool={pool} explained={explained} disabled={busy}
        opened={first === null && row !== null && row.design === false && !row.started} onChange={change} onMore={() => undefined}
      />
      <div className="sn-go">
        <button type="submit" className="sh-blue" data-get="" disabled={busy || lacking || problem !== null} aria-busy={busy || undefined}>
          {row ? (busy ? words.edit.saving : words.edit.save) : busy ? words.getting : words.get}
        </button>
        {cancel ? <button type="button" className="sh-words" data-cancel="" disabled={busy} onClick={leave}>{words.cancel}</button> : null}
      </div>
      {lacking ? <WhyNot data={data} words={words} onGo={onGo} onWrite={onWrite} /> : problem ? <p className="sn-why" role="status">{words.problems[problem]}</p> : null}
      {said ? <p className="sn-why" role="alert">{said}</p> : null}
    </form>
  );
}
/** The page may have been written in since the form was opened: «все» stays all of it, and no count is more than there is. */
function settled(form: SendForm, pool: Pool, asIs: boolean): SendForm {
  if (asIs) return form;
  const { settings } = form;
  if (settings.design) {
    const ids = pool.subjects.filter((one) => one.ready > 0).map((one) => one.id);
    const all = withLook({ ...settings, subject_ids: ids.length ? ids : settings.subject_ids }, true, pool);
    return { ...form, settings: pool.total > MAX_ITEMS ? { ...all, item_count: Math.min(settings.item_count, all.item_count) } : all };
  }
  return { ...form, settings: withLook(settings, false, pool) satisfies QuizSettings };
}

/** Nothing can be sent yet: what is missing, by its number, and the way there. */
function WhyNot({ data, words, onGo, onWrite }: { data: SheetData; words: SendWords; onGo: SendPageProps['onGo']; onWrite: () => void }) {
  const { questions, numbers, exam } = data.get();
  const first = [...questions.values()].find((question) => question.lack !== null);
  return (
    <p className="sn-why" role="status">
      {first ? lackAct(first.lack!, numbers.get(first.id)!, first.kind, exam) : words.empty}{' '}
      <button type="button" className="sh-link" data-why="" onClick={() => (first ? onGo({ key: 'why', id: first.id, n: null, words: '', act: 'finish' }) : onWrite())}>{first ? words.openQuestion : words.openQuestions}</button>
    </p>
  );
}

// ─────────────────────────────────────────────── to close, to delete

function AskDialog({ ask, words, onClose, onDone }: { ask: Ask; words: SendWords; onClose: () => void; onDone: (row: Awaited<ReturnType<typeof closeQuiz>> | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { act, row } = ask;
  const yes = async () => {
    setBusy(true);
    setSaid(null);
    try {
      if (act === 'close') onDone(await closeQuiz(row.id));
      else { await deleteQuiz(row.id); onDone(null); }
    } catch (error) {
      setSaid(errorText(error, QA_ERRORS));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={act === 'close' ? words.ask.close : words.ask.remove(row.title)} bare onClose={onClose}
      foot={
        <>
          <button type="button" className="sh-line" data-autofocus="" disabled={busy} onClick={onClose}>{words.ask.no}</button>
          <button type="button" className="sh-line" data-bad={act === 'remove' || undefined} data-yes="" disabled={busy} aria-busy={busy || undefined} onClick={() => void yes()}>{act === 'close' ? words.ask.closeYes : words.ask.removeYes}</button>
        </>
      }
    >
      <p>{act === 'close' ? words.ask.closeText(row.writing) : words.ask.removeText}</p>
      {said ? <p className="sn-why" role="alert">{said}</p> : null}
    </Dialog>
  );
}
