/**
 * A small constructor on the landing (owner, 2026-10-19: «особенно про конструктор не забудь»; 2026-12-25 after the real
 * one, components/studio): a test is written on a white sheet, a press on a letter marks the right answer, and the
 * question appears on the pupil's phone beside it. «Оформление» has the colour, the letters and the ground. Everything
 * runs here, on the device: nothing is saved or sent.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { uiIcon } from '../studio/icons';
import { BUILDER_SECTION, EXAMPLE } from './copy3';
import { MiniPupil } from './MiniPupil';
import { SheetQuestion, type SheetActs } from './MiniSheet';
import { blank, lackOf, MOST_QUESTIONS, READY, START, type MiniKind, type MiniQuestion } from './miniModel';
import './miniStudio.css';

const ACCENTS = [
  { id: 'blue', label: 'Синий', color: '#2869dd' },
  { id: 'green', label: 'Зелёный', color: '#1f8a4c' },
  { id: 'orange', label: 'Оранжевый', color: '#c45a16' },
  { id: 'violet', label: 'Фиолетовый', color: '#6f45cf' },
] as const;
const FONTS = [{ id: 'onest', label: 'Обычный' }, { id: 'serif', label: 'С засечками' }] as const;
const GROUNDS = [{ id: 'plain', label: 'Ровный' }, { id: 'soft', label: 'В цвет теста' }, { id: 'image', label: 'Картинка' }] as const;
const TABS = [{ id: 'write', label: 'Вопросы' }, { id: 'look', label: 'Оформление' }, { id: 'take', label: BUILDER_SECTION.takeTab }] as const;
type Tab = (typeof TABS)[number]['id'];
const FULL = `Здесь помещается ${MOST_QUESTIONS} вопросов. В своём тесте их может быть несколько сотен.`;

/** What was just opened or added, in view inside the sheet; the landing itself is never scrolled. */
function showIn(sheet: HTMLElement, node: HTMLElement): void {
  const AIR = 12;
  const box = sheet.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  if (box.height === 0 || typeof sheet.scrollTo !== 'function') return;
  let by = 0;
  if (rect.bottom > box.bottom - AIR) by = rect.bottom - box.bottom + AIR;
  if (rect.top - by < box.top + AIR) by = rect.top - box.top - AIR; // one taller than the sheet: its top
  if (by === 0) return;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  sheet.scrollTo({ top: sheet.scrollTop + by, behavior: still ? 'auto' : 'smooth' });
}

function Choice<T extends string>({ items, value, onChange, label, render }: { items: ReadonlyArray<{ id: T; label: string }>; value: T; onChange: (id: T) => void; label: string; render?: (id: T) => ReactNode }) {
  return (
    <div className="ms-choice" role="group" aria-label={label}>
      <span className="ms-choice-l">{label}</span>
      <span className="ms-choice-b">
        {items.map((item) => <button key={item.id} type="button" aria-pressed={value === item.id} aria-label={render ? item.label : undefined} onClick={() => onChange(item.id)}>{render ? render(item.id) : item.label}</button>)}
      </span>
    </div>
  );
}

export default function MiniStudio() {
  const [title, setTitle] = useState<string>(EXAMPLE.testTitle);
  const [questions, setQuestions] = useState<MiniQuestion[]>(START);
  const [open, setOpen] = useState<number | null>(2);
  const [tab, setTab] = useState<Tab>('write');
  const [accent, setAccent] = useState<(typeof ACCENTS)[number]['id']>('blue');
  const [font, setFont] = useState<(typeof FONTS)[number]['id']>('onest');
  const [ground, setGround] = useState<(typeof GROUNDS)[number]['id']>('soft');
  const [said, setSaid] = useState('');
  const sheet = useRef<HTMLDivElement>(null);
  const nextId = useRef(START.length + 1);
  /** Where to go once the sheet is drawn: the question to bring into view, and its line to write in. */
  const [goTo, setGoTo] = useState<{ id: number; field?: string } | null>(null);

  useEffect(() => {
    const to = goTo;
    const node = to && sheet.current?.querySelector<HTMLElement>(`[data-q="${to.id}"]`);
    if (!to || !node || !sheet.current) return;
    const field = to.field ? node.querySelector<HTMLTextAreaElement>(`[data-f="${to.field}"] textarea`) : null;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
    showIn(sheet.current, node);
  }, [goTo]);

  const full = questions.length >= MOST_QUESTIONS;
  const change: SheetActs['change'] = (id, patch) => setQuestions((all) => all.map((one) => (one.id === id ? { ...one, ...patch } : one)));
  const acts: SheetActs = {
    open: (id, field) => { setGoTo({ id, field }); setOpen(id); setSaid(''); },
    change,
    mark: (id, at) => {
      const was = questions.find((one) => one.id === id)!.right;
      // One stray press never changes an answer: at rest a letter marks only while there is none (as in write/hand.ts).
      if (open !== id && was !== null) acts.open(id, 'stem');
      else change(id, { right: was === at ? null : at });
    },
    add: (kind: MiniKind, after) => {
      if (full) { setSaid(FULL); return; }
      const id = nextId.current++;
      setQuestions((all) => {
        const at = after === undefined ? all.length : all.findIndex((one) => one.id === after) + 1;
        return [...all.slice(0, at), { id, ...blank(kind) }, ...all.slice(at)];
      });
      acts.open(id, 'stem');
    },
    move: (id, by) => {
      const from = questions.findIndex((one) => one.id === id);
      const next = [...questions];
      next.splice(from + by, 0, ...next.splice(from, 1));
      setQuestions(next);
      setGoTo({ id });
      setSaid(`Теперь это вопрос ${from + by + 1}.`);
    },
    remove: (id) => {
      const at = questions.findIndex((one) => one.id === id) + 1;
      setQuestions((all) => all.filter((one) => one.id !== id));
      setOpen(null);
      setSaid(`Вопрос ${at} удалён.`);
    },
  };
  const [pasted, setPasted] = useState(false);
  const paste = () => {
    const made = READY.slice(0, MOST_QUESTIONS - questions.length).map((one) => ({ id: nextId.current++, ...one }));
    if (!made.length) { setSaid(FULL); return; }
    setQuestions([...questions, ...made]);
    setOpen(null);
    setPasted(true);
    setGoTo({ id: made[0].id });
    setSaid(`Добавлено: ${made.length === 1 ? '1 вопрос' : `${made.length} вопроса`}.`);
  };

  const ready = useMemo(() => questions.filter((one) => lackOf(one) === null), [questions]);
  const waiting = questions.flatMap((one, i) => (lackOf(one) ? [i + 1] : []));
  const color = ACCENTS.find((item) => item.id === accent)!.color;
  const name = title.trim() || 'Тест без названия';

  return (
    <div className="ms" data-font={font} data-bg={ground} data-tab={tab} style={{ '--ms-acc': color } as CSSProperties}>
      <div className="ms-tabs" role="group" aria-label="Что показать">
        {TABS.map((item) => <button key={item.id} type="button" data-tab={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}
      </div>
      <div ref={sheet} className="ms-sheet">
        <input className="ms-title" type="text" maxLength={80} autoComplete="off" aria-label="Название теста" placeholder="Название теста" value={title} onChange={(event) => setTitle(event.target.value)} />
        <p className="ms-sub">{EXAMPLE.subject}</p>
        {questions.map((one, i) => <SheetQuestion key={one.id} one={one} n={i + 1} open={open === one.id} first={i === 0} last={i === questions.length - 1} acts={acts} />)}
        <div className="ms-add">
          <button type="button" className="ms-ink" onClick={() => acts.add('one')}>{uiIcon('plus')}Вопрос</button>
          <button type="button" className="ms-plain" onClick={() => acts.add('tf')}>Верно или неверно</button>
          <button type="button" className="ms-plain" onClick={() => acts.add('word')}>Короткий ответ</button>
          {pasted ? null : <button type="button" className="ms-plain" onClick={paste}>Вставить готовые вопросы</button>}
        </div>
        <p className="ms-said" aria-live="polite">{said}</p>
      </div>
      <div className="ms-look">
        <Choice label="Цвет" items={ACCENTS} value={accent} onChange={setAccent} render={(id) => <i className="ms-sw" style={{ background: ACCENTS.find((one) => one.id === id)!.color }} />} />
        <Choice label="Шрифт заголовков" items={FONTS} value={font} onChange={setFont} />
        <Choice label="Фон" items={GROUNDS} value={ground} onChange={setGround} />
        <p className="ms-look-n">В своём тесте можно поставить свою картинку на обложку и на фон.</p>
      </div>
      <div className="ms-take">
        <p className="ms-take-h">{BUILDER_SECTION.takeTab}</p>
        <MiniPupil title={name} ready={ready} waiting={waiting} paper={ground === 'image'} />
      </div>
    </div>
  );
}
