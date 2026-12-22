import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchSheet, getSheetWrite, startSheetWrite, subscribeSheetWrites, type SheetResponse } from '../api/cheatSheet';
import { loadExamBundle, type ExamRow } from '../api/exams';
import { fetchSheetEvents, type LearningEvent } from '../api/learning';
import { WRITE } from '../components/exams/copyWrite';
import { useFrame } from '../components/exams/useFrame';
import { useAuth } from '../hooks/useAuth';
import { buildSheet, sheetHashes } from '../lib/exams/cheatSheet';
import { phoneExamDay } from '../lib/exams/format';
import {
  bySubject,
  countMarks,
  drawTicket,
  fixedTickets,
  newAttemptId,
  planToday,
  readGroups,
  selfAttempt,
  ticketMinutes,
  writtenItems,
  type Mark,
  type WrittenItem,
  type WrittenTicket,
} from '../lib/exams/written';
import { saveOralAttempt } from '../lib/oral/oralPersistence';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import '../styles/paper.css';
import '../components/exams/exams.css';
import '../components/exams/write.css';

type Loaded = { exam: ExamRow; sheet: SheetResponse; events: LearningEvent[] };
type Load = { status: 'loading' } | { status: 'failed' } | { status: 'missing' } | ({ status: 'ready' } & Loaded);

/**
 * One step of a run. 'learn' — a new question: its answer is read and then learnt point by point (the point's name
 * is shown, the student recalls its words, looks, and says «Помню» or «Ещё раз» until every point is remembered);
 * 'drill' — the points not remembered in a check, the same way once more; 'recall' — the whole answer from memory,
 * then the check by points (owner 04.12: «оно рассчитано на то что ты уже что-то знаешь… нам нужно выучить»).
 */
interface Step {
  item: WrittenItem;
  mode: 'learn' | 'drill' | 'recall';
  /** A second try in the same run, after a missed point. */
  retry?: boolean;
  /** 'drill': the ids of the points to go through; without it, every point of the answer. */
  points?: string[];
}

interface Result {
  item: WrittenItem;
  marks: Record<string, Mark>;
}

interface Run {
  kind: 'study' | 'ticket';
  ticket: WrittenTicket | null;
  steps: Step[];
  index: number;
  /** 'sheet' — a ticket's questions with the clock; then each question is checked in turn. */
  phase: 'sheet' | 'read' | 'drill' | 'recall' | 'check';
  /** 'drill': the points still to remember, the first is the one on the screen; `shown` — its words are open. */
  drill: string[];
  shown: boolean;
  plan: boolean;
  marks: Record<string, Mark>;
  results: Result[];
  startedAt: number;
  stepStartedAt: number;
  deadline: number | null;
  save: 'idle' | 'saving' | 'failed';
  attemptId: string;
}

const MARKS: readonly Mark[] = ['covered', 'partial', 'missing'];

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function firstPhase(step: Step | undefined, kind: Run['kind']): Run['phase'] {
  if (kind === 'ticket') return 'sheet';
  return step?.mode === 'learn' ? 'read' : step?.mode === 'drill' ? 'drill' : 'recall';
}

/** The points a step goes through one by one. */
function drillIds(step: Step | undefined): string[] {
  if (!step) return [];
  return step.points ?? (step.item.question.rubric?.points ?? []).map((point) => point.id);
}

/**
 * A point's text under its heading. The answer's paragraph often starts with the heading itself («Парадигмы: …»):
 * the heading stands above it already, so the text goes without it, from a capital letter.
 */
export function pointBody(title: string, text: string): string {
  const body = text.trim();
  if (!body) return title;
  const head = `${title.trim()}:`;
  if (title.trim() && body.toLowerCase().startsWith(head.toLowerCase())) {
    const rest = body.slice(head.length).trim();
    if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return body;
}

/** The question's points as its answer: a heading and the answer's own paragraph (the point's text). */
function Answer({ item, headingsOnly = false }: { item: WrittenItem; headingsOnly?: boolean }) {
  const points = item.question.rubric?.points ?? [];
  return (
    <ol className="wr-points" data-plan={headingsOnly ? '' : undefined}>
      {points.map((point) => (
        <li key={point.id}>
          <span className="wr-point-t">{point.title}</span>
          {headingsOnly ? null : <span className="wr-point-x">{pointBody(point.title, point.source_quote)}</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * /exams/:id/write — «Письменная подготовка» (owner, 04.12): the exam's questions learnt by writing the answer from
 * memory and checking oneself against the answer's points. Today's share (new questions spread over the days to the
 * exam, and yesterday's to repeat), a ticket against the clock (45 minutes for four questions), progress by subject.
 * No model here: the points are the lecture's own answer, the marks are the student's; each checked answer is saved as
 * the app saves any answer (record_oral_attempt), so «Осталось выучить» and the day plan count it.
 */
export default function ExamWrite() {
  const { id: examId = '' } = useParams();
  const { user } = useAuth();
  const frame = useFrame<HTMLDivElement>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [run, setRun] = useState<Run | null>(null);
  const [done, setDone] = useState<{ run: Run; spentMs: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [ticketNumber, setTicketNumber] = useState<number | null>(null);
  const alive = useRef(true);
  const nowPoint = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const reload = useCallback(
    async (quiet = false) => {
      if (!examId) return;
      if (!quiet) setLoad({ status: 'loading' });
      try {
        const [bundle, sheet] = await Promise.all([loadExamBundle(examId), fetchSheet(examId)]);
        if (!bundle) {
          if (alive.current) setLoad({ status: 'missing' });
          return;
        }
        const hashes = sheetHashes(sheet.questions);
        const events = hashes.length > 0 ? await fetchSheetEvents(hashes) : [];
        if (alive.current) setLoad({ status: 'ready', exam: bundle.exam, sheet, events });
      } catch {
        if (alive.current && !quiet) setLoad({ status: 'failed' });
      }
    },
    [examId],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  // the points being prepared (the sheet's write job): the page follows it and reads the sheet again when it ends
  const write = useSyncExternalStore(subscribeSheetWrites, () => getSheetWrite(examId));
  const wasRunning = useRef(false);
  useEffect(() => {
    if (write.phase === 'running') wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      void reload(true);
    }
  }, [write.phase, reload]);
  const serverJob = load.status === 'ready' && load.sheet.job !== null;
  useEffect(() => {
    if (serverJob && write.phase === 'idle') void startSheetWrite(examId, undefined, { follow: true });
  }, [serverJob, write.phase, examId]);

  // a ticket's clock
  const ticking = run !== null && run.deadline !== null && run.phase === 'sheet';
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  // learning by points: the point in hand stays in view, between the top line and the buttons
  const drillAt = run !== null && run.phase === 'drill' ? `${run.index}:${run.drill[0] ?? ''}:${run.shown}` : null;
  useEffect(() => {
    const point = nowPoint.current;
    if (drillAt !== null && point && typeof point.scrollIntoView === 'function') point.scrollIntoView({ block: 'nearest' });
  }, [drillAt]);

  const examTitle = load.status === 'ready' ? load.exam.title : '';
  useDocumentTitle(examTitle ? `${WRITE.title}: ${examTitle}` : WRITE.title);

  const view = useMemo(() => {
    if (load.status !== 'ready') return null;
    const moment = Date.now();
    const titles = load.exam.ticket_layout.section_titles ?? [];
    const items = writtenItems(load.sheet.questions, buildSheet(load.sheet.questions, load.events, moment, { examDate: load.exam.exam_date }).blocks, moment, titles);
    const plan = planToday(items, moment, load.exam.exam_date);
    const tickets = fixedTickets(items, load.exam.ticket_layout.tickets);
    const perTicket = tickets[0]?.items.length ?? load.exam.ticket_layout.per_ticket;
    return { items, plan, tickets, perTicket, subjects: bySubject(items) };
    // `done` and `run` change what «today» holds: the view is rebuilt when a run ends and the events are read again
  }, [load]);

  const begin = (kind: Run['kind'], steps: Step[], ticket: WrittenTicket | null) => {
    if (steps.length === 0) return;
    const started = Date.now();
    setDone(null);
    setNow(started);
    setRun({
      kind,
      ticket,
      steps,
      index: 0,
      phase: firstPhase(steps[0], kind),
      drill: steps[0].mode === 'drill' ? drillIds(steps[0]) : [],
      shown: false,
      plan: false,
      marks: {},
      results: [],
      startedAt: started,
      stepStartedAt: started,
      deadline: kind === 'ticket' ? started + ticketMinutes(steps.length) * 60_000 : null,
      save: 'idle',
      attemptId: newAttemptId(),
    });
    window.scrollTo({ top: 0 });
  };

  const startToday = (extra = false) => {
    if (!view) return;
    const fresh = extra ? view.items.filter((item) => item.status === 'new').slice(0, Math.max(1, Math.min(5, view.plan.perDay))) : view.plan.fresh;
    const reviews = extra ? [] : view.plan.reviews;
    // yesterday's first; new questions go in groups of about three: each is learnt point by point, and recalled whole
    // after the group's others, so the answer is no longer before the eyes and not yet forgotten either
    const steps: Step[] = reviews.map((item): Step => ({ item, mode: 'recall' }));
    for (const group of readGroups(fresh)) {
      steps.push(...group.map((item): Step => ({ item, mode: 'learn' })), ...group.map((item): Step => ({ item, mode: 'recall' })));
    }
    begin('study', steps, null);
  };

  const startTicket = (ticket: WrittenTicket | null) => {
    if (!ticket) return;
    begin('ticket', ticket.items.map((item): Step => ({ item, mode: 'recall' })), ticket);
  };

  const finish = (ended: Run) => {
    setRun(null);
    setDone({ run: ended, spentMs: Date.now() - ended.startedAt });
    window.scrollTo({ top: 0 });
    void reload(true);
  };

  const advance = (current: Run, steps: Step[], results: Result[]) => {
    const index = current.index + 1;
    if (index >= steps.length) {
      finish({ ...current, steps, results });
      return;
    }
    const started = Date.now();
    setRun({
      ...current,
      steps,
      results,
      index,
      phase: current.kind === 'ticket' ? 'check' : firstPhase(steps[index], 'study'),
      drill: current.kind === 'study' && steps[index].mode === 'drill' ? drillIds(steps[index]) : [],
      shown: false,
      plan: false,
      marks: {},
      stepStartedAt: started,
      save: 'idle',
      attemptId: newAttemptId(),
    });
    window.scrollTo({ top: 0 });
  };

  const saveAndNext = async () => {
    if (!run || run.save === 'saving') return;
    const step = run.steps[run.index];
    const marks = run.marks;
    setRun({ ...run, save: 'saving' });
    try {
      const payload = selfAttempt({
        attemptId: run.attemptId,
        question: step.item.question,
        marks,
        durationSeconds: (Date.now() - (run.kind === 'ticket' ? run.startedAt : run.stepStartedAt)) / 1000 / (run.kind === 'ticket' ? run.steps.length : 1),
      });
      await saveOralAttempt(user?.id ?? null, payload);
    } catch {
      if (alive.current) setRun((current) => (current ? { ...current, save: 'failed' } : current));
      return;
    }
    if (!alive.current) return;
    const results = [...run.results, { item: step.item, marks }];
    let steps = run.steps;
    if (run.kind === 'study' && !step.retry) {
      // what was not remembered is gone through point by point right away…
      const weak = (step.item.question.rubric?.points ?? []).filter((point) => marks[point.id] !== 'covered').map((point) => point.id);
      if (weak.length > 0) steps = [...steps.slice(0, run.index + 1), { item: step.item, mode: 'drill' as const, points: weak }, ...steps.slice(run.index + 1)];
      // …and with a point left out the question comes once more at the end of the run
      if (Object.values(marks).includes('missing')) steps = [...steps, { item: step.item, mode: 'recall' as const, retry: true }];
    }
    advance(run, steps, results);
  };

  /** Learning by points: the point on the screen is remembered (it leaves) or goes to the end of the line. */
  const drillNext = (know: boolean) => {
    if (!run) return;
    const [current, ...rest] = run.drill;
    const left = know || current === undefined ? rest : [...rest, current];
    if (left.length === 0) advance(run, run.steps, run.results);
    else setRun({ ...run, drill: left, shown: false });
  };

  // ───────────────────────────── the screens ─────────────────────────────

  const head = (
    <header className="wr-head">
      <p className="ex-crumb">
        <Link to={`/exams/${examId}`}>{WRITE.back}</Link>
      </p>
      <h1 className="ex-h1 wr-h1">{WRITE.title}</h1>
    </header>
  );

  if (load.status !== 'ready' || !view) {
    return (
      <div className="sf-page wr-page" ref={frame.ref} data-frame={frame.size}>
        {head}
        {load.status === 'loading' ? (
          <p className="wr-note" role="status" aria-busy="true" />
        ) : (
          <div className="wr-box" role="alert">
            <p>{load.status === 'missing' ? WRITE.empty : WRITE.loadFailed}</p>
            {load.status === 'failed' ? (
              <button type="button" className="sf-link" onClick={() => void reload()}>
                {WRITE.retry}
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // ── a run
  if (run) {
    const step = run.steps[run.index];
    const points = step.item.question.rubric?.points ?? [];
    const allMarked = points.every((point) => run.marks[point.id]);
    // a point not remembered brings more steps (the points once more), so the button says «Дальше»
    const weak = points.some((point) => run.marks[point.id] && run.marks[point.id] !== 'covered');
    const last = run.index === run.steps.length - 1 && !(run.kind === 'study' && weak && !step.retry);
    const order = [...new Set(run.steps.map((entry) => entry.item.question.question_id))];
    const markWords = run.kind === 'ticket' ? WRITE.ticketMarks : WRITE.marks;
    const left = run.deadline === null ? null : run.deadline - now;

    if (run.phase === 'sheet') {
      return (
        <div className="sf-page wr-page" ref={frame.ref} data-frame={frame.size}>
          <header className="wr-run-head">
            <p className="wr-run-name">{WRITE.ticketName(run.ticket?.number ?? null)}</p>
            <p className="wr-clock" role="timer" data-over={left !== null && left <= 0 ? '' : undefined}>
              {left !== null && left > 0 ? WRITE.timeLeft(clock(left)) : WRITE.timeOver}
            </p>
            <button type="button" className="sf-link" data-muted="" onClick={() => setRun(null)}>
              {WRITE.quit}
            </button>
          </header>
          <ol className="wr-ticket">
            {run.steps.map((entry) => (
              <li key={entry.item.question.question_id}>
                <span className="wr-subject">{entry.item.subject}</span>
                <span className="wr-q">{entry.item.question.text}</span>
              </li>
            ))}
          </ol>
          <div className="wr-bar">
            <p className="wr-note">{WRITE.ticketNote}</p>
            <button type="button" className="sf-primary" onClick={() => setRun({ ...run, phase: 'check', stepStartedAt: Date.now() })}>
              {WRITE.ticketCheck}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="sf-page wr-page" ref={frame.ref} data-frame={frame.size}>
        <header className="wr-run-head">
          <p className="wr-run-name">
            {run.kind === 'ticket' ? `${WRITE.ticketName(run.ticket?.number ?? null)} · ` : ''}
            {WRITE.progress(order.indexOf(step.item.question.question_id) + 1, order.length)}
          </p>
          <button type="button" className="sf-link" data-muted="" onClick={() => (run.results.length > 0 ? finish(run) : setRun(null))}>
            {WRITE.quit}
          </button>
        </header>
        <section className="wr-card" aria-labelledby="wr-q">
          {step.item.subject ? <p className="wr-subject">{step.item.subject}</p> : null}
          <h2 className="wr-q" id="wr-q" data-short={run.phase === 'drill' ? '' : undefined}>
            {step.item.question.text}
          </h2>

          {run.phase === 'read' ? (
            <>
              <h3 className="wr-h3">{WRITE.readTitle}</h3>
              <Answer item={step.item} />
              <div className="wr-bar">
                <button type="button" className="sf-link" data-muted="" onClick={() => advance(run, run.steps, run.results)}>
                  {WRITE.readSkip}
                </button>
                <button type="button" className="sf-primary" onClick={() => setRun({ ...run, phase: 'drill', drill: drillIds(step), shown: false })}>
                  {WRITE.readNext}
                </button>
              </div>
            </>
          ) : null}

          {run.phase === 'drill' ? (
            <>
              <h3 className="wr-h3">
                {step.mode === 'drill' ? WRITE.drillAgainTitle : WRITE.drillTitle(points.findIndex((point) => point.id === run.drill[0]) + 1, points.length)}
              </h3>
              <ol className="wr-points wr-points--drill">
                {points.map((point) => {
                  const state = point.id === run.drill[0] ? 'now' : run.drill.includes(point.id) ? 'left' : 'done';
                  return (
                    <li key={point.id} ref={state === 'now' ? nowPoint : undefined} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
                      <span className="wr-point-t">{point.title}</span>
                      {state !== 'now' ? null : run.shown ? (
                        <span className="wr-point-x">{pointBody(point.title, point.source_quote)}</span>
                      ) : (
                        <span className="wr-ask">{WRITE.drillAsk}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
              <div className={run.shown ? 'wr-bar wr-bar--stick' : 'wr-bar wr-bar--stick wr-bar--end'}>
                {run.shown ? (
                  <>
                    <button type="button" className="wr-mark" onClick={() => drillNext(false)}>
                      {WRITE.drillAgain}
                    </button>
                    <button key="know" type="button" className="sf-primary" autoFocus onClick={() => drillNext(true)}>
                      {WRITE.drillKnow}
                    </button>
                  </>
                ) : (
                  <button key={`show-${run.drill[0]}`} type="button" className="sf-primary" autoFocus onClick={() => setRun({ ...run, shown: true })}>
                    {WRITE.drillShow}
                  </button>
                )}
              </div>
            </>
          ) : null}

          {run.phase === 'recall' ? (
            <>
              <h3 className="wr-h3">{WRITE.recallTitle}</h3>
              <p className="wr-note">{WRITE.recallNote}</p>
              {run.plan ? (
                <>
                  <h3 className="wr-h3 wr-h3--quiet">{WRITE.planTitle}</h3>
                  <Answer item={step.item} headingsOnly />
                </>
              ) : null}
              <div className="wr-bar">
                {run.plan ? null : (
                  <button type="button" className="sf-link" onClick={() => setRun({ ...run, plan: true })}>
                    {WRITE.showPlan}
                  </button>
                )}
                <button type="button" className="sf-primary" onClick={() => setRun({ ...run, phase: 'check' })}>
                  {WRITE.check}
                </button>
              </div>
            </>
          ) : null}

          {run.phase === 'check' ? (
            <>
              <h3 className="wr-h3">{run.kind === 'ticket' ? WRITE.ticketCheckTitle : WRITE.checkTitle}</h3>
              <ol className="wr-points wr-points--check">
                {points.map((point) => (
                  <li key={point.id}>
                    <span className="wr-point-t">{point.title}</span>
                    <span className="wr-point-x">{pointBody(point.title, point.source_quote)}</span>
                    <span className="wr-marks" role="group" aria-label={point.title}>
                      {MARKS.map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          className="wr-mark"
                          data-mark={mark}
                          aria-pressed={run.marks[point.id] === mark}
                          disabled={run.save === 'saving'}
                          onClick={() => setRun({ ...run, marks: { ...run.marks, [point.id]: mark }, save: run.save === 'failed' ? 'idle' : run.save })}
                        >
                          {markWords[mark]}
                        </button>
                      ))}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="wr-bar">
                {run.save === 'failed' ? (
                  <p className="wr-note" role="alert">
                    {WRITE.saveFailed}
                  </p>
                ) : run.kind === 'study' && allMarked && Object.values(run.marks).includes('missing') && !step.retry ? (
                  <p className="wr-note">{WRITE.again}</p>
                ) : null}
                <button type="button" className="sf-primary" disabled={!allMarked || run.save === 'saving'} onClick={() => void saveAndNext()}>
                  {run.save === 'saving' ? WRITE.saving : run.save === 'failed' ? WRITE.retry : last ? WRITE.finish : WRITE.next}
                </button>
              </div>
            </>
          ) : null}
        </section>
      </div>
    );
  }

  // ── a run just ended
  if (done) {
    const ticket = done.run.kind === 'ticket';
    // a question answered twice in a run (a second try) counts by its last answer
    const lastByQuestion = new Map(done.run.results.map((result) => [result.item.question.question_id, result]));
    const results = [...lastByQuestion.values()];
    let written = 0;
    let total = 0;
    const missed: Array<{ question: string; titles: string[] }> = [];
    for (const result of results) {
      const points = result.item.question.rubric?.points ?? [];
      const counts = countMarks(result.marks, points.map((point) => point.id));
      written += counts.covered;
      total += counts.total;
      const titles = points.filter((point) => result.marks[point.id] !== 'covered').map((point) => point.title);
      if (titles.length > 0) missed.push({ question: result.item.question.text, titles });
    }
    return (
      <div className="sf-page wr-page" ref={frame.ref} data-frame={frame.size}>
        {head}
        <section className="wr-card" aria-labelledby="wr-done">
          <h2 className="wr-done-t" id="wr-done">
            {ticket ? WRITE.ticketDoneTitle(done.run.ticket?.number ?? null) : WRITE.doneTitle}
          </h2>
          <p className="wr-done-line">
            {ticket ? `${WRITE.ticketDoneLine(written, total)} ${WRITE.timeSpent(clock(done.spentMs))}` : WRITE.doneLine(written, total)}
          </p>
          <h3 className="wr-h3">{WRITE.doneMissed}</h3>
          {missed.length === 0 ? (
            <p className="wr-note">{WRITE.doneNone}</p>
          ) : (
            <ul className="wr-missed">
              {missed.map((entry) => (
                <li key={entry.question}>
                  <span className="wr-missed-q">{entry.question}</span>
                  <span className="wr-missed-p">{entry.titles.join(' · ')}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="wr-bar">
            <button type="button" className="sf-primary" onClick={() => setDone(null)}>
              {(view.plan.daysLeft ?? 0) < 0 ? WRITE.practiceBack : WRITE.doneBack}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ── the home: today, a ticket, the subjects
  const { plan, tickets, perTicket, subjects } = view;
  // The day after the exam: its day is named, and the plan by days gives way to training.
  const passed = plan.daysLeft !== null && plan.daysLeft < 0;
  const sheet = load.sheet;
  const preparing = write.phase === 'running';
  const unmapped = sheet.questions.length > 0 && plan.total === 0 && sheet.toWrite === 0 && !preparing;
  const todayCount = plan.fresh.length + plan.reviews.length;
  const picked = ticketNumber !== null ? tickets.find((ticket) => ticket.number === ticketNumber) ?? null : null;

  return (
    <div className="sf-page wr-page" ref={frame.ref} data-frame={frame.size}>
      {head}
      <p className="wr-lede">{WRITE.how}</p>

      {sheet.questions.length === 0 ? <p className="wr-box">{WRITE.empty}</p> : null}
      {unmapped ? (
        <p className="wr-box">
          {WRITE.needMapping}{' '}
          <Link className="sf-link" to={`/exams/${examId}`}>
            {WRITE.back}
          </Link>
        </p>
      ) : null}

      {sheet.toWrite > 0 || preparing ? (
        <section className="wr-box" aria-live="polite">
          {preparing ? (
            <p role="status">{WRITE.preparing(write.done, write.total)}</p>
          ) : (
            <>
              <p>
                {WRITE.needPoints(sheet.toWrite)} {sheet.units > 0 ? WRITE.pointsCost(sheet.units) : WRITE.pointsFree}
              </p>
              {write.phase === 'failed' || write.phase === 'interrupted' ? <p role="alert">{write.message ?? WRITE.prepareFailed}</p> : null}
              <button type="button" className="sf-primary" onClick={() => void startSheetWrite(examId)}>
                {WRITE.prepare}
              </button>
            </>
          )}
        </section>
      ) : null}

      {plan.total > 0 ? (
        <>
          <p className="wr-facts">
            {plan.daysLeft === null ? null : <span>{passed ? phoneExamDay(load.exam.kind, load.exam.exam_date) : WRITE.days(plan.daysLeft)}</span>}
            <span>{WRITE.learned(plan.learned, plan.total)}</span>
          </p>

          <div className="wr-grid">
            <section className="wr-card" aria-labelledby="wr-today">
              <h2 className="wr-card-t" id="wr-today">
                {passed ? WRITE.practiceTitle : WRITE.todayTitle}
              </h2>
              {todayCount > 0 ? (
                <>
                  <p className="wr-big">{WRITE.today(plan.fresh.length, plan.reviews.length)}</p>
                  {passed ? <p className="wr-note">{WRITE.practiceNote}</p> : plan.newLater > 0 ? <p className="wr-note">{WRITE.later(plan.newLater)}</p> : null}
                  <div className="wr-bar">
                    <button type="button" className="sf-primary" onClick={() => startToday()}>
                      {WRITE.start}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="wr-note">
                    {plan.learned === plan.total ? (passed ? WRITE.practiceAllLearned : WRITE.allLearned) : plan.newLater > 0 ? WRITE.todayNoneNew(plan.newLater) : WRITE.todayNone}
                  </p>
                  {plan.newLater > 0 ? (
                    <div className="wr-bar">
                      <button type="button" className="sf-link" onClick={() => startToday(true)}>
                        {WRITE.more}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </section>

            <section className="wr-card" aria-labelledby="wr-ticket">
              <h2 className="wr-card-t" id="wr-ticket">
                {WRITE.ticketTitle(ticketMinutes(perTicket))}
              </h2>
              <p className="wr-note">{WRITE.ticketText}</p>
              <div className="wr-bar wr-bar--start">
                <button type="button" className="sf-secondary" onClick={() => startTicket(drawTicket(view.items, load.exam.ticket_layout.tickets, perTicket))}>
                  {WRITE.ticketRandom}
                </button>
                {tickets.length > 0 ? (
                  <span className="wr-pick">
                    <label htmlFor="wr-ticket-n">{WRITE.ticketPick}</label>
                    <select id="wr-ticket-n" value={ticketNumber ?? ''} onChange={(event) => setTicketNumber(event.target.value ? Number(event.target.value) : null)}>
                      <option value="" />
                      {tickets.map((ticket) => (
                        <option key={ticket.number ?? 0} value={ticket.number ?? ''}>
                          {ticket.number}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="sf-link" disabled={!picked} onClick={() => startTicket(picked)}>
                      {WRITE.ticketGo}
                    </button>
                  </span>
                ) : null}
              </div>
            </section>
          </div>

          {subjects.length > 1 ? (
            <section className="wr-subjects" aria-labelledby="wr-subjects">
              <h2 className="wr-card-t" id="wr-subjects">
                {WRITE.subjectsTitle}
              </h2>
              <ul>
                {subjects.map((subject) => (
                  <li key={subject.subject}>
                    <span className="wr-subj-t">{subject.subject}</span>
                    <span className="wr-meter" aria-hidden="true">
                      <i data-done="" style={{ width: `${(100 * subject.learned) / subject.total}%` }} />
                      <i data-started="" style={{ width: `${(100 * subject.started) / subject.total}%` }} />
                    </span>
                    <span className="wr-subj-n">{WRITE.subjectLine(subject.learned, subject.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {plan.without > 0 ? <p className="wr-note">{WRITE.without(plan.without)}</p> : null}
        </>
      ) : null}
    </div>
  );
}
