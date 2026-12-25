/** The sheet of the small constructor: a question at rest is print, the open one has its fields and its tools under it. */
import type { KeyboardEvent, ReactNode } from 'react';
import { uiIcon } from '../studio/icons';
import { Glyph } from './glyphs';
import { lackOf, LETTERS, MOST_OPTIONS, pointsWord, shownOptions, TF, type MiniKind, type MiniQuestion } from './miniModel';

const LACKS = {
  stem: 'Напишите вопрос',
  options: 'Напишите хотя бы два варианта',
  right: 'Нажмите на букву верного ответа',
  word: 'Напишите верный ответ',
};
const lackWords = (one: MiniQuestion) => {
  const lack = lackOf(one);
  return lack && (one.kind === 'tf' && lack === 'right' ? 'Отметьте, верно это или нет' : LACKS[lack]);
};

/** A line that grows with its text: the copy behind the field gives the height (the browser's own way is not in all of them). */
function Line({ value, label, hint, field, onText, onEnter, children }: { value: string; label: string; hint: string; field: string; onText: (text: string) => void; onEnter?: () => void; children?: ReactNode }) {
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onEnter?.();
  };
  return (
    <span className="ms-line" data-f={field}>
      <span className="ms-grow" data-text={value || hint}>
        <textarea rows={1} maxLength={300} value={value} aria-label={label} placeholder={hint} onChange={(event) => onText(event.target.value.replace(/\n/g, ' '))} onKeyDown={onKey} />
      </span>
      {children}
    </span>
  );
}

export interface SheetActs {
  open: (id: number, field?: string) => void;
  change: (id: number, patch: Partial<MiniQuestion>) => void;
  mark: (id: number, at: number) => void;
  add: (kind: MiniKind, after?: number) => void;
  move: (id: number, by: number) => void;
  remove: (id: number) => void;
}

function Letter({ one, at, onMark }: { one: MiniQuestion; at: number; onMark: () => void }) {
  return (
    <button type="button" className="ms-letter" aria-pressed={one.right === at} aria-label={`Вариант ${LETTERS[at]} верный`} onClick={(event) => { event.stopPropagation(); onMark(); }}>
      {LETTERS[at]}
    </button>
  );
}
function TrueFalse({ one, onMark }: { one: MiniQuestion; onMark: (at: number) => void }) {
  return (
    <div className="ms-tf" role="group" aria-label="Верный ответ">
      {TF.map((name, at) => <button key={name} type="button" aria-pressed={one.right === at} onClick={(event) => { event.stopPropagation(); onMark(at); }}>{name}</button>)}
    </div>
  );
}

function AtRest({ one, acts }: { one: MiniQuestion; acts: SheetActs }) {
  const lack = lackWords(one);
  return (
    <>
      <div className="ms-q-top">
        <button type="button" className="ms-stem" data-empty={one.stem.trim() ? undefined : ''} onClick={(event) => { event.stopPropagation(); acts.open(one.id, 'stem'); }}>{one.stem.trim() || 'Вопрос без текста'}</button>
        <span className="ms-pts-l">{one.points}{'\u00a0'}{pointsWord(one.points)}</span>
      </div>
      {one.kind === 'one' ? (
        <div className="ms-opts">
          {shownOptions(one).map(({ at, text }) => (
            <div key={at} className="ms-o" data-right={one.right === at ? '' : undefined}>
              <Letter one={one} at={at} onMark={() => acts.mark(one.id, at)} />
              <span>{text}</span>
            </div>
          ))}
        </div>
      ) : one.kind === 'tf' ? <TrueFalse one={one} onMark={(at) => acts.mark(one.id, at)} /> : one.word.trim() ? <p className="ms-word">Ответ: <b>{one.word.trim()}</b></p> : null}
      {lack ? <p className="ms-ask">{lack}</p> : null}
    </>
  );
}

function Open({ one, first, last, acts }: { one: MiniQuestion; first: boolean; last: boolean; acts: SheetActs }) {
  const { id, options } = one;
  const lack = lackWords(one);
  const write = (at: number, text: string) => acts.change(id, { options: options.map((was, i) => (i === at ? text : was)) });
  const drop = (at: number) => acts.change(id, { options: options.filter((_, i) => i !== at), right: one.right === null || one.right === at ? null : one.right - (one.right > at ? 1 : 0) });
  // Enter leads down the sheet: to the next option, to a new one, and from an empty last one to the next question.
  const enter = (at: number) => {
    if (at < options.length - 1) { acts.open(id, `opt${at + 1}`); return; }
    if (options[at].trim() && options.length < MOST_OPTIONS) { acts.change(id, { options: [...options, ''] }); acts.open(id, `opt${at + 1}`); return; }
    if (!options[at].trim() && options.length > 2) drop(at);
    acts.add('one', id);
  };
  return (
    <>
      <Line field="stem" label="Вопрос" hint={one.kind === 'tf' ? 'Утверждение, верное или нет' : 'Вопрос'} value={one.stem} onText={(stem) => acts.change(id, { stem })} onEnter={() => (one.kind === 'one' ? acts.open(id, 'opt0') : one.kind === 'word' ? acts.open(id, 'word') : acts.add('one', id))} />
      {one.kind === 'one' ? (
        <div className="ms-opts" data-edit="">
          {options.map((text, at) => (
            <div key={at} className="ms-o" data-right={one.right === at ? '' : undefined}>
              <Letter one={one} at={at} onMark={() => acts.mark(id, at)} />
              <Line field={`opt${at}`} label={`Вариант ${LETTERS[at]}`} hint={`Вариант ${LETTERS[at]}`} value={text} onText={(next) => write(at, next)} onEnter={() => enter(at)}>
                {one.right === at ? <em>верный</em> : null}
                {options.length > 2 ? <button type="button" className="ms-x" aria-label={`Убрать вариант ${LETTERS[at]}`} onClick={() => drop(at)}>{uiIcon('close')}</button> : null}
              </Line>
            </div>
          ))}
        </div>
      ) : one.kind === 'tf' ? <TrueFalse one={one} onMark={(at) => acts.mark(id, at)} /> : (
        <div className="ms-word-in"><span>Ответ:</span><Line field="word" label="Верный ответ" hint="одно слово или два" value={one.word} onText={(word) => acts.change(id, { word })} onEnter={() => acts.add('one', id)} /></div>
      )}
      <div className="ms-under">
        {one.kind === 'one' && options.length < MOST_OPTIONS ? <button type="button" className="ms-plain" onClick={() => { acts.change(id, { options: [...options, ''] }); acts.open(id, `opt${options.length}`); }}>{uiIcon('plus')}Добавить вариант</button> : null}
        {lack ? <p className="ms-ask">{lack}</p> : null}
      </div>
      <div className="ms-foot">
        <span className="ms-pts">
          <button type="button" aria-label="Убрать балл" disabled={one.points <= 1} onClick={() => acts.change(id, { points: one.points - 1 })}>−</button>
          <span>{one.points}{'\u00a0'}{pointsWord(one.points)}</span>
          <button type="button" aria-label="Добавить балл" disabled={one.points >= 10} onClick={() => acts.change(id, { points: one.points + 1 })}>+</button>
        </span>
        <span className="ms-foot-r">
          <button type="button" aria-label="Поднять вопрос" disabled={first} onClick={() => acts.move(id, -1)}><Glyph char="↑" /></button>
          <button type="button" aria-label="Опустить вопрос" disabled={last} onClick={() => acts.move(id, 1)}><Glyph char="↓" /></button>
          <button type="button" aria-label="Удалить вопрос" onClick={() => acts.remove(id)}>{uiIcon('trash')}</button>
        </span>
      </div>
    </>
  );
}

export function SheetQuestion({ one, n, open, first, last, acts }: { one: MiniQuestion; n: number; open: boolean; first: boolean; last: boolean; acts: SheetActs }) {
  return (
    <div className="ms-q" data-q={one.id} data-open={open ? '' : undefined} role="group" aria-label={`Вопрос ${n}`} onClick={open ? undefined : () => acts.open(one.id, 'stem')}>
      <span className="ms-no" aria-hidden="true">{n}</span>
      {open ? <Open one={one} first={first} last={last} acts={acts} /> : <AtRest one={one} acts={acts} />}
    </div>
  );
}
