/**
 * «Новый тест» (the teacher's first card of the first run and the guide's «Тесты»): «Тесты» and the blue «Новый тест»;
 * questions pasted as they are in Word into «Вставить готовые вопросы»; on the sheet a press on the right variant of the
 * question that had none; «Отправить ученикам», «Получить ссылку» and the link with its QR code. Every word is the
 * screens' own (components/studio/copySheet.ts, components/send/copySend.ts); the example is a chemistry test.
 */
import { useRef } from 'react';
import { opacity, put, useEls, useFrame } from '../../reel/engine';
import { ease, seg } from '../../reel/timeline';
import { Wordmark } from '../../film/kit';
import { TESTS_VIEW } from '../../quick/copyQuick';
import { sendWords, TESTS } from '../../send/copySend';
import { lackWords, sheetWords } from '../../studio/copySheet';
import type { ClipStep } from '../types';
import { Loop, Plus, arrive, leave, press } from './kit';
import './quick.css';

const SHEET = sheetWords(false);
const SEND = sendWords(false);

export const QUICK_TOTAL = 13800;

/** Scene times (ms). */
export const QK = {
  door: 1000,
  paste: 1500,
  lines: 2600,
  add: 4100,
  sheet: 4600,
  pick: 6700,
  send: 8300,
  form: 8800,
  get: 10300,
  link: 10700,
} as const;

export const QUICK_STEPS: readonly ClipStep[] = [
  { at: 0, caption: `Откройте «${TESTS.title}» и нажмите «${TESTS.add}».`, still: 900 },
  { at: 2300, caption: 'Вставьте вопросы из Word или напишите их на листе.', still: 3800 },
  { at: 4800, caption: 'Нажмите на верный вариант, если он не отмечен.', still: 7400 },
  { at: 8000, caption: `Нажмите «${SEND.title}», затем «${SEND.get}».`, still: 12600 },
];

export const QUICK_EXAMPLE = {
  title: 'Кислоты и основания, 9 Б',
  lines: [
    '1. Какой индикатор краснеет',
    'в кислой среде?',
    'а) фенолфталеин',
    'б) лакмус *',
    '',
    '2. Сколько атомов водорода',
    'в молекуле воды?',
    'Ответ: 2',
    '',
    '3. Какая кислота в желудке?',
    'а) соляная б) уксусная',
  ],
  questions: [
    { stem: 'Какой индикатор краснеет в кислой среде?', options: ['фенолфталеин', 'лакмус'], right: 1 },
    { stem: 'Сколько атомов водорода в молекуле воды?', answer: '2' },
    { stem: 'Какая кислота в желудке?', options: ['соляная', 'уксусная'], right: -1 },
  ],
  link: 'meldy.ru/k/p4x8m2k9t6qa',
} as const;

const LETTERS = ['А', 'Б'];

/** A QR code drawn as a picture (a fixed pattern: the clip's code is not meant to be scanned). */
function Qr() {
  const n = 25;
  const cells: Array<[number, number]> = [];
  let seed = 11;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const finder = (x: number, y: number) => x < 7 && y < 7;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      if (finder(x, y) || finder(n - 1 - x, y) || finder(x, n - 1 - y)) continue;
      if (next() < 0.47) cells.push([x, y]);
    }
  }
  const square = (x: number, y: number) => (
    <g key={`f${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} fill="#0b121c" />
      <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} fill="#0b121c" />
    </g>
  );
  return (
    <svg className="qx-qr-code" viewBox={`-1 -1 ${n + 2} ${n + 2}`} aria-hidden="true" shapeRendering="crispEdges">
      <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" />
      {square(0, 0)}
      {square(n - 7, 0)}
      {square(0, n - 7)}
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#0b121c" />
      ))}
    </svg>
  );
}

function Strip() {
  return (
    <div className="sx-strip">
      <Wordmark className="sx-strip-mark" />
      {['Сегодня', 'Экзамены', 'Лекции', 'Повторение', 'Прогресс'].map((item) => (
        <span key={item} className={item === 'Экзамены' ? 'is-on' : undefined}>
          {item}
        </span>
      ))}
    </div>
  );
}

export function QuickScene() {
  const root = useRef<HTMLDivElement>(null);
  const { one, all } = useEls(root);
  useFrame((l) => {
    // 1 · «Тесты»: the one door.
    press(one('door'), l, QK.door, 0.06);
    leave(one('tests'), l, QK.paste);

    // 2 · the pasted lines all at once, how many questions are in them, and «Добавить».
    arrive(one('paste'), l, QK.paste);
    all('line').forEach((line, at) => opacity(line, seg(l, QK.lines + at * 18, 160)));
    opacity(one('placeholder'), 1 - seg(l, QK.lines - 60, 120));
    opacity(one('how'), 1 - seg(l, QK.lines + 260, 160));
    opacity(one('found'), seg(l, QK.lines + 380, 220));
    press(one('add'), l, QK.add, 0.06);
    leave(one('pasteout'), l, QK.sheet);

    // 3 · the sheet: the question without its answer; the press marks «соляная».
    arrive(one('sheet'), l, QK.sheet);
    all('q').forEach((card, at) => {
      const p = ease.out(seg(l, QK.sheet + 300 + at * 150, 520));
      opacity(card, p);
      put(card, 'transform', `translate3d(0,${(28 * (1 - p)).toFixed(1)}px,0)`);
    });
    const marked = l >= QK.pick + 60;
    opacity(one('ask'), marked ? 0 : 1);
    press(one('pick'), l, QK.pick, 0.04);
    put(one('pick'), 'background', marked ? '#e2f2e5' : '#fff');
    put(one('pick'), 'box-shadow', marked ? 'inset 0 0 0 3px #8acb97' : 'inset 0 0 0 2px #e4e4de');
    press(one('send'), l, QK.send, 0.06);
    leave(one('sheetout'), l, QK.form);

    // 4 · the settings as rows, «Получить ссылку»; the link with its QR code.
    arrive(one('form'), l, QK.form);
    press(one('get'), l, QK.get, 0.06);
    leave(one('formout'), l, QK.link);
    arrive(one('link'), l, QK.link);
    const qr = ease.out(seg(l, QK.link + 500, 520));
    opacity(one('qr'), qr);
    put(one('qr'), 'transform', `scale(${(0.94 + 0.06 * qr).toFixed(4)})`);
  });

  const { questions } = QUICK_EXAMPLE;
  const { rows } = SEND;
  return (
    <div ref={root} className="mr-scene">
      <Loop total={QUICK_TOTAL}>
        <Strip />

        {/* 1 · «Экзамены | Тесты» on «Тесты». */}
        <div data-a="tests" className="sx-screen">
          <div className="qx-switch">
            <span>
              {TESTS_VIEW.exams} <small>1</small>
            </span>
            <span className="is-on">
              {TESTS_VIEW.tests} <small>2</small>
            </span>
          </div>
          <p className="fm-h1 qx-h1">{TESTS.title}</p>
          <span data-a="door" className="fm-btn fm-btn--blue sx-pill qx-door">
            <Plus />
            <span className="sx-pill-t">{TESTS.add}</span>
          </span>
          {[['Кислоты и основания', 12], ['Входной тест по химии', 8]].map(([title, n], at) => (
            <div key={title} className={`fm-card qx-test qx-test--${at + 1}`}>
              <div>
                <p className="qx-test-t">{title}</p>
                <p className="qx-test-m">{`${TESTS.questions(n as number)} · ${TESTS.notSent}`}</p>
              </div>
              <span className="qx-line-btn">{SEND.title}</span>
            </div>
          ))}
        </div>

        {/* 2 · «Вставить готовые вопросы». */}
        <div data-a="paste" className="sx-screen" style={{ opacity: 0 }}>
          <div data-a="pasteout" className="sx-screen">
            <div className="fm-card qx-dialog">
              <p className="qx-h2">{SHEET.start.paste}</p>
              <div className="qx-field qx-field--text">
                <p data-a="placeholder" className="qx-placeholder">
                  1. …
                </p>
                {QUICK_EXAMPLE.lines.map((line, at) => (
                  <p key={at} data-a="line" className="qx-line" style={{ opacity: 0 }}>
                    {line || '\u00a0'}
                  </p>
                ))}
              </div>
              <p className="qx-said">
                <span data-a="how">{SHEET.paste.how}</span>
                <span data-a="found" style={{ opacity: 0 }}>
                  {`${SHEET.paste.found(3)} ${SHEET.paste.bare(1)}`}
                </span>
              </p>
              <span data-a="add" className="fm-btn fm-btn--blue sx-pill qx-go">
                <span className="sx-pill-t">{SHEET.paste.add(3)}</span>
              </span>
            </div>
          </div>
        </div>

        {/* 3 · the sheet. */}
        <div data-a="sheet" className="sx-screen" style={{ opacity: 0 }}>
          <div data-a="sheetout" className="sx-screen">
            <p className="fm-h1 qx-h1 qx-h1--sheet">{QUICK_EXAMPLE.title}</p>
            <span data-a="send" className="fm-btn fm-btn--blue sx-pill qx-send">
              <span className="sx-pill-t">{SEND.title}</span>
            </span>
            <div className="qx-qs">
              {questions.map((question, n) => (
                <div key={question.stem} data-a="q" className="qx-q" style={{ opacity: 0 }}>
                  <p className="qx-q-stem">
                    <b>{n + 1}</b>
                    {question.stem}
                    {'right' in question && question.right < 0 ? <em data-a="ask">{lackWords('answer', false)}</em> : null}
                  </p>
                  {'options' in question ? (
                    <div className="qx-row">
                      {question.options.map((option, at) => (
                        <span key={option} data-a={question.right < 0 && at === 0 ? 'pick' : undefined} className={`qx-opt${at === question.right ? ' is-right' : ''}`}>
                          <b>{LETTERS[at]}</b>
                          {option}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="qx-short">{question.answer}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 4 · «Отправить ученикам»: the settings, then the link and its QR code. */}
        <div data-a="form" className="sx-screen" style={{ opacity: 0 }}>
          <div data-a="formout" className="sx-screen">
            <div className="fm-card qx-dialog qx-form">
              <p className="qx-h2">{SEND.title}</p>
              {[
                [rows.who.label, rows.who.options.guests],
                [rows.time.label, rows.time.none],
                [rows.attempts.label, rows.attempts.some(1)],
                [rows.review.label, rows.review.options.answers],
              ].map(([label, value]) => (
                <p key={label} className="qx-set">
                  {label}
                  <b>{value}</b>
                </p>
              ))}
              <span data-a="get" className="fm-btn fm-btn--blue sx-pill qx-go">
                <span className="sx-pill-t">{SEND.get}</span>
              </span>
            </div>
          </div>
        </div>
        <div data-a="link" className="sx-screen" style={{ opacity: 0 }}>
          <div className="fm-card qx-dialog qx-share">
            <p className="qx-h2">{QUICK_EXAMPLE.title}</p>
            <div className="qx-got">
              <div data-a="qr" className="qx-qr" style={{ opacity: 0 }}>
                <Qr />
              </div>
              <div>
                <p className="qx-url">{QUICK_EXAMPLE.link}</p>
                <span className="fm-btn fm-btn--blue sx-pill qx-go">
                  <span className="sx-pill-t">{SEND.link.copy}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </Loop>
    </div>
  );
}
