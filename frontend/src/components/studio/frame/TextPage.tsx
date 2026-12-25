import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parsePaste } from '../../../api/containers';
import { fromText, glanceText, TEXT_SYNTAX, toText, type TextProblem, type TextResult } from '../../../lib/studio/textFormat';
import type { SheetData, TextPlan } from '../../../types/sheet';
import type { TestDoc } from '../../../types/testDoc';
import { looksLikeQuestion, questionLine, replaceParagraphs, studioMarkup } from '../../quick/studioPaste';
import { ruleWords, sheetWords } from '../copySheet';
import { useSheet } from '../kit/useSheet';
import type { HeldText } from '../leave';
import { chevron } from '../write/QuestionFoot';
import { Dialog } from './Dialog';

/** The line of words under the heading is worked out when the hand rests. */
const GLANCE_MS = 250;
/** So many lines that cannot be read are named at once. */
const PROBLEMS = 5;
const UNFINISHED = { unfinished: true } as const;

/** The paragraphs the text adds to the page, run by run: two pastes in two places stay in two places. */
export function newRuns(before: TestDoc, after: TestDoc): string[][] {
  const had = new Set(before.blocks.map((block) => block.id));
  const runs: string[][] = [[]];
  for (const block of after.blocks) {
    if (block.type === 'text' && !had.has(block.id)) runs[runs.length - 1].push(block.text);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  return runs.filter((run) => run.length);
}

/** Questions in the text, and the first paragraph that is none and was not there before. */
export function glance(text: string, had: readonly string[]): { questions: number; odd: number | null; more: number } {
  const { questions, texts } = glanceText(text);
  const old = [...had];
  const fresh = texts.filter((one) => { const at = old.indexOf(one.text); if (at >= 0) old.splice(at, 1); return at < 0; });
  const written = looksLikeQuestion(fresh.map((one) => one.text).join('\n'));
  const lines = fresh.map((one) => ({ line: one.line, ...questionLine(one.text.split('\n')[0]) }));
  // A text of the page that was only put another way is still that text.
  const odd = lines.filter((one) => !written || !one.reads).slice(old.length);
  return { questions: questions + (written ? lines.filter((one) => one.asks).length : 0), odd: odd[0]?.line ?? null, more: Math.max(0, odd.length - 1) };
}

type Asked = { plan: TextPlan; odd: string[] };
interface TextPageProps {
  data: SheetData;
  /** The words here that are not on the sheet yet, or null: the frame asks about them before anything takes them away. */
  onHeld: (held: HeldText | null) => void;
  /** Back to the sheet. */
  onDone: () => void;
}
/** «Править текстом»: the whole test in one field. It goes to the sheet by the same rule as a press there. */
export function TextPage({ data, onHeld, onDone }: TextPageProps) {
  const doc = useSheet(data, (now) => now.doc);
  const questions = useSheet(data, (now) => now.questions);
  const exam = useSheet(data, (now) => now.exam);
  const words = sheetWords(exam);
  const base = useMemo(() => {
    const page = data.written();
    return toText(page.doc, page.items);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page is read again when it is another one
  }, [data, doc, questions]);
  const had = useMemo(() => glanceText(base).texts.map((one) => one.text), [base]);

  const area = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState(base);
  const [changed, setChanged] = useState(false);
  const [seen, setSeen] = useState(() => glance(base, had));
  const [state, setState] = useState<'reading' | 'offline' | null>(null);
  const [problems, setProblems] = useState<TextProblem[]>([]);
  const [asked, setAsked] = useState<Asked | null>(null);
  /** Who asked to apply waits for the answer in the dialog. */
  const answer = useRef<(applied: boolean) => void>(() => undefined);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); void data.refreshPeople(); }, [data]);
  // The page changed under the text (undo, a number the server gave): it follows while it holds nothing of its own.
  useEffect(() => { if (!changed) setText(base); }, [base, changed]);
  useEffect(() => {
    const timer = window.setTimeout(() => setSeen(glance(text, had)), GLANCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, had]);

  const put = (plan: TextPlan) => {
    data.applyText(plan);
    setChanged(false);
    setAsked(null);
  };
  const apply = async (): Promise<boolean> => {
    if (!changed) return true;
    setProblems([]);
    setState(null);
    const page = data.written();
    let value = text;
    let result = fromText(value, page.doc, page.items, UNFINISHED);
    // Questions written as in Word are read by the same server that reads a paste.
    const pasted = newRuns(page.doc, result.doc).filter((run) => looksLikeQuestion(run.join('\n')));
    if (pasted.length) {
      setState('reading');
      try {
        for (const run of pasted) {
          const { markup, found } = studioMarkup(await parsePaste(run.join('\n\n')), true);
          if (found) value = replaceParagraphs(value, run, markup);
        }
      } catch {
        setState('offline');
        return false;
      }
      setState(null);
      result = fromText(value, page.doc, page.items, UNFINISHED);
      // Its lines are named by their numbers: the field shows the text they are counted in.
      if (result.problems.length) setText(value);
    }
    if (result.problems.length) { setProblems(result.problems); return false; }
    return confirm(result, page.doc);
  };
  const confirm = (result: TextResult, before: TestDoc): boolean | Promise<boolean> => {
    const plan = data.planText(result);
    const odd = newRuns(before, result.doc).flat().flatMap((one) => one.split('\n'));
    if (!plan.closed.length && !plan.removed.length && !odd.length) { put(plan); return true; }
    setAsked({ plan, odd });
    return new Promise<boolean>((done) => { answer.current = done; });
  };
  const close = (applied: boolean) => {
    setAsked(null);
    answer.current(applied);
  };
  const drop = () => { setText(base); setChanged(false); setProblems([]); close(false); };
  const done = () => { void apply().then((applied) => { if (applied) onDone(); }); };

  const now = useRef({ apply, drop });
  now.current = { apply, drop };
  useEffect(() => { onHeld(changed ? { apply: () => now.current.apply(), drop: () => now.current.drop() } : null); }, [changed, onHeld]);
  useEffect(() => () => onHeld(null), [onHeld]);

  const toLine = (line: number) => {
    const field = area.current;
    if (!field) return;
    const lines = text.split('\n');
    const from = lines.slice(0, line - 1).reduce((sum, one) => sum + one.length + 1, 0);
    field.focus();
    field.setSelectionRange(from, from + (lines[line - 1]?.length ?? 0));
    field.scrollTop = Math.max(0, (line - 4) * (parseFloat(getComputedStyle(field).lineHeight) || 27));
  };
  const link = (line: number, say: ReactNode) => <button type="button" className="sh-link" data-line={line} onClick={() => toLine(line)}>{say}</button>;

  return (
    <main className="kf-text">
      <div className="kf-text-h">
        <div>
          <h1 ref={heading} tabIndex={-1}>{words.text.title}</h1>
          <p role="status" data-text-line="">
            {state === 'reading' ? words.paste.reading
              : state === 'offline' ? <>{words.paste.offline} <button type="button" className="sh-link" onClick={done}>{words.paste.retry}</button></>
              : <>{words.text.found(seen.questions)}{seen.odd ? <>, {link(seen.odd, words.text.odd(seen.odd))}{seen.more ? words.text.oddMore(seen.more) : ''}</> : null}</>}
          </p>
        </div>
        <div className="kf-text-b">
          {changed ? <button type="button" className="sh-words" data-text="drop" onClick={() => { drop(); onDone(); }}>{words.text.drop}</button> : null}
          <button type="button" className="sh-ink" data-text="apply" disabled={state === 'reading'} onClick={done}>{words.text.apply}</button>
        </div>
      </div>
      {problems.length ? (
        <ul className="kf-text-bad" role="alert">
          {problems.slice(0, PROBLEMS).map((one, at) => <li key={at}>{link(one.line, one.message)}</li>)}
        </ul>
      ) : null}
      <details className="kf-how">
        <summary>{words.text.how}{chevron}</summary>
        <div>
          <dl>{TEXT_SYNTAX.map(({ mark, words: does }) => <div key={mark}><dt>{mark.trim()}</dt><dd>{does}</dd></div>)}</dl>
          <p>{words.text.howText}</p>
        </div>
      </details>
      <textarea
        ref={area} className="kf-text-t" aria-label={words.text.title} spellCheck={false} value={text}
        onChange={(event) => { setText(event.target.value); setChanged(true); setProblems([]); setState(null); }}
        onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); done(); } }}
      />
      {asked ? <PlanDialog asked={asked} exam={exam} onBack={() => close(false)} onDrop={() => { drop(); onDone(); }} onGo={() => { put(asked.plan); answer.current(true); }} /> : null}
    </main>
  );
}

function PlanDialog({ asked: { plan, odd }, exam, onBack, onDrop, onGo }: { asked: Asked; exam: boolean; onBack: () => void; onDrop: () => void; onGo: () => void }) {
  const { text, question } = sheetWords(exam);
  const closed = plan.closed.length > 0;
  const goes = plan.removed.length ? text.removes(plan.removed, plan.removedAnswered) : '';
  return (
    <Dialog
      title={closed ? text.closed : text.check}
      onClose={onBack}
      foot={
        <>
          <button type="button" className="sh-line" data-plan="back" onClick={onBack}>{text.back}</button>
          {closed ? <button type="button" className="sh-line" data-plan="drop" onClick={onDrop}>{text.drop}</button> : <button type="button" className="sh-ink" data-plan="go" data-autofocus="" onClick={onGo}>{text.go}</button>}
        </>
      }
    >
      {closed ? (
        <ul className="kf-plan">{plan.closed.map(({ n, hold, kind }, at) => <li key={at}><b>{question.no(n)}.</b> {ruleWords(hold, kind, n, exam).text}</li>)}</ul>
      ) : (
        <div className="kf-plan">
          {goes ? <p><b>{goes.slice(0, goes.indexOf('.') + 1)}</b>{goes.slice(goes.indexOf('.') + 1)}</p> : null}
          {odd.length ? <p>{text.oddNote(odd[0].slice(0, 60), odd.length - 1)}</p> : null}
          {plan.asks.length ? <p>{text.asks(plan.asks)}</p> : null}
        </div>
      )}
    </Dialog>
  );
}
