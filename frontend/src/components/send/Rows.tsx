import { useId, useState } from 'react';
import { DEFAULT_LIMIT, LIMIT_OPTIONS } from '../../lib/quizzes/guard';
import { MAX_ITEMS, PASS_OPTIONS } from '../../lib/quizzes/quizModel';
import type { Uuid } from '../../types/container';
import { LOCKED_SETTINGS, QUIZ_ACCENTS, type QuizProtection, type QuizReview, type QuizRow, type QuizSettings } from '../../types/quiz';
import { countChoices, nextHour, weekOn, whoOf, withWho, WHO_CHOICES } from '../quiz/setupModel';
import { chevron } from '../studio/write/QuestionFoot';
import { dayWords, type SendWords } from './copySend';
import { Cover } from './Cover';
import { DateRow, Note, Row, type Choice } from './Row';
import { attemptChoices, closesPast, closing, DAYS, differs, passChoices, poolIn, timeChoices, withCount, withLook, withSubject, type Closes, type Pool, type SendForm } from './sendModel';

const REVIEWS: readonly QuizReview[] = ['answers', 'mistakes_then_answers', 'mistakes', 'score'];
const GUARDS: readonly QuizProtection[] = ['off', 'normal', 'strict'];

interface RowsProps {
  testId: Uuid;
  /** The test's own name: what a link is called when it is given none. */
  title: string;
  words: SendWords;
  form: SendForm;
  /** The link whose settings these are; null: a new one. */
  row: QuizRow | null;
  pool: Pool;
  /** Some of the questions are explained. */
  explained: boolean;
  disabled: boolean;
  /** «Ещё настройки» is open from the start. */
  opened: boolean;
  onChange: (form: SendForm) => void;
  onMore: (open: boolean) => void;
}
/** The settings of a link: the five a teacher decides each time, and the rest folded, with a line of what is not as usual. */
export function Rows({ testId, title, words, form, row, pool, explained, disabled, opened, onChange, onMore }: RowsProps) {
  const ids = useId();
  const [more, setMore] = useState(opened);
  const { rows } = words;
  const { settings: now } = form;
  const put = (patch: Partial<QuizSettings>) => onChange({ ...form, settings: { ...now, ...patch } });
  const locked = (key: keyof QuizSettings) => row?.started === true && (LOCKED_SETTINGS as readonly string[]).includes(key);
  const each = { disabled };
  const list = <T extends string | number | null>(values: readonly T[], say: (value: T) => string): Choice<T>[] => values.map((value) => ({ value, words: say(value) }));

  const saved = row?.closes_at ?? null;
  const closes: Choice<Closes>[] = [
    ...(row && (row.state === 'closed' || saved) ? [{ value: 'keep' as const, words: row.state === 'closed' ? rows.closes.closed : rows.closes.until(dayWords(saved)) }] : []),
    ...DAYS.filter((n) => row?.state === 'closed' || !saved || Date.parse(closing(form, n)) !== Date.parse(saved)).map((n) => ({ value: n, words: rows.closes.days(dayWords(closing(form, n)), n) })),
    { value: 'at', words: rows.closes.at },
    { value: 'never', words: rows.closes.never },
  ];
  const chooseCloses = (value: Closes) => onChange({ ...form, closes: value, settings: { ...now, closes_at: value === 'at' ? (now.closes_at && Date.parse(now.closes_at) > Date.now() ? now.closes_at : weekOn(new Date())) : value === 'keep' ? saved : now.closes_at } });
  const chooseOpens = (value: SendForm['opens']) => onChange({ ...form, opens: value, settings: { ...now, opens_at: value === 'at' ? now.opens_at ?? nextHour(new Date()) : now.opens_at } });

  const who = whoOf(now);
  const own = now.design === true;
  const inPool = own ? pool.total : poolIn(pool, now.subject_ids);
  const guard = now.protection ?? 'off';
  const review = [
    who === 'guests' && now.review === 'answers' && 'early',
    now.review === 'mistakes_then_answers' && form.closes === 'never' && 'noEnd',
    explained && (now.review === 'score' || now.review === 'mistakes') && 'noWhy',
  ].filter(Boolean) as Array<'early' | 'noEnd' | 'noWhy'>;
  const counts = countChoices(inPool, now.item_count).reverse();
  const line = differs(form, words, pool, { title, opens: dayWords(now.opens_at) });
  const past = closesPast(form);

  return (
    <>
      <div className="sn-rows">
        <Row {...each} id="who" label={rows.who.label} value={who} choices={list(WHO_CHOICES, (one) => rows.who.options[one])} onChange={(value) => onChange({ ...form, settings: withWho(now, value) })} />
        <Row {...each} id="time" label={rows.time.label} locked={locked('time_limit_min')} value={now.time_limit_min} choices={list(timeChoices(now.time_limit_min), (n) => (n === null ? rows.time.none : rows.time.some(n)))} onChange={(value) => put({ time_limit_min: value })} />
        <Row {...each} id="closes" label={rows.closes.label} value={form.closes} choices={closes} onChange={chooseCloses} said={past ? `${ids}-past` : undefined} />
        {form.closes === 'at' ? <DateRow id="closes-at" label={rows.closes.field} value={now.closes_at} disabled={disabled} onChange={(value) => put({ closes_at: value })} /> : null}
        {past ? <Note id={`${ids}-past`}>{words.problems.past}</Note> : null}
        <Row {...each} id="attempts" label={rows.attempts.label} value={now.attempts} choices={list(attemptChoices(now.attempts), (n) => (n === null ? rows.attempts.any : rows.attempts.some(n)))} onChange={(value) => put({ attempts: value })} />
        <Row {...each} id="review" label={rows.review.label} value={now.review} choices={list(REVIEWS, (one) => rows.review.options[one])} onChange={(value) => put({ review: value })} said={review.length ? `${ids}-review` : undefined} />
        {review.length ? (
          <Note id={`${ids}-review`}>
            {review.map((one) => (
              <span key={one}>{rows.review[one]} {one === 'early' && form.closes !== 'never' ? <button type="button" className="sh-link" data-later="" disabled={disabled} onClick={() => put({ review: 'mistakes_then_answers' })}>{rows.review.later}</button> : null} </span>
            ))}
          </Note>
        ) : null}
      </div>

      <details className="sn-more" open={more} onToggle={(event) => { const { open } = event.currentTarget; if (open === more) return; setMore(open); onMore(open); }}>
        <summary><span>{words.more}<small>{line || words.moreUsual}</small></span>{chevron}</summary>
        {more ? (
          <div className="sn-rows">
            <label className="sn-row">
              <span className="sn-row-l">{rows.title.label}</span>
              <input className="sn-field" data-set="title" maxLength={120} autoComplete="off" value={now.title} placeholder={title} disabled={disabled} onChange={(event) => put({ title: event.target.value })} />
            </label>
            <Row {...each} id="opens" label={rows.opens.label} value={form.opens} choices={[{ value: 'now', words: rows.opens.now }, { value: 'at', words: rows.opens.at }]} onChange={chooseOpens} />
            {form.opens === 'at' ? <DateRow id="opens-at" label={rows.opens.field} value={now.opens_at} disabled={disabled} onChange={(value) => put({ opens_at: value })} /> : null}

            <Row {...each} id="look" label={rows.look.label} locked={locked('design')} value={own ? 'own' : 'plain'} choices={[{ value: 'own', words: rows.look.own }, { value: 'plain', words: rows.look.plain }]} onChange={(value) => onChange({ ...form, settings: withLook(now, value === 'own', pool) })} />
            {own ? null : (
              <>
                <Note>{now.item_count < inPool ? rows.look.fewer : rows.look.note}</Note>
                <Cover testId={testId} path={now.cover_path} words={rows.cover} disabled={disabled} onChange={(cover_path) => put({ cover_path })} />
                <Row {...each} id="accent" label={rows.accent.label} value={now.accent} choices={list(QUIZ_ACCENTS, (one) => rows.accent.options[one])} onChange={(value) => put({ accent: value })} />
                {pool.subjects.length > 1 ? (
                  <fieldset className="sn-row sn-ticks" disabled={disabled || locked('subject_ids')}>
                    <legend className="sn-row-l">{rows.subjects.label}</legend>
                    <span>
                      {pool.subjects.map((subject) => (
                        <label key={subject.id}>
                          <input type="checkbox" checked={now.subject_ids.includes(subject.id)} disabled={subject.ready === 0 && !now.subject_ids.includes(subject.id)} onChange={() => onChange({ ...form, settings: withSubject(now, subject.id, pool) })} />
                          <span>{subject.title}<small>{rows.subjects.of(subject.ready)}</small></span>
                        </label>
                      ))}
                    </span>
                  </fieldset>
                ) : null}
              </>
            )}
            <Row {...each} id="count" label={rows.count.label} locked={locked('item_count') || inPool === 0} value={now.item_count} choices={counts.map(({ value, all }) => ({ value, words: all ? rows.count.all(value) : value === MAX_ITEMS ? rows.count.most(value) : String(value) }))} onChange={(value) => onChange({ ...form, settings: withCount(now, value, pool) })} />
            {own ? null : (
              <>
                {now.item_count < inPool ? <Row {...each} id="set" label={rows.set.label} locked={locked('same_set')} value={now.same_set ? 'same' : 'own'} choices={[{ value: 'same', words: rows.set.same }, { value: 'own', words: rows.set.own }]} onChange={(value) => put({ same_set: value === 'same' })} /> : null}
                <Row {...each} id="order" label={rows.order.label} locked={locked('shuffle_items')} value={now.shuffle_items ? 'mixed' : 'same'} choices={[{ value: 'same', words: rows.order.same }, { value: 'mixed', words: rows.order.mixed }]} onChange={(value) => put({ shuffle_items: value === 'mixed' })} />
              </>
            )}
            <Row {...each} id="options" label={rows.options.label} locked={locked('shuffle_options')} value={now.shuffle_options ? 'mixed' : 'same'} choices={[{ value: 'mixed', words: rows.options.mixed }, { value: 'same', words: rows.options.same }]} onChange={(value) => put({ shuffle_options: value === 'mixed' })} />
            <Row {...each} id="back" label={rows.back.label} value={now.allow_back ? 'yes' : 'no'} choices={[{ value: 'yes', words: rows.back.yes }, { value: 'no', words: rows.back.no }]} onChange={(value) => put({ allow_back: value === 'yes' })} />
            <Row {...each} id="pass" label={rows.pass.label} value={now.pass_percent} choices={list(passChoices(PASS_OPTIONS, now.pass_percent), (n) => (n === null ? rows.pass.none : rows.pass.some(n)))} onChange={(value) => put({ pass_percent: value })} />
            {now.attempts === 1 ? null : <Row {...each} id="grading" label={rows.grading.label} value={now.grading} choices={[{ value: 'best', words: rows.grading.best }, { value: 'last', words: rows.grading.last }]} onChange={(value) => put({ grading: value })} />}
            <Row {...each} id="guard" label={rows.guard.label} locked={locked('protection')} value={guard} choices={list(GUARDS, (one) => rows.guard.options[one])} onChange={(value) => put({ protection: value })} said={guard === 'off' ? undefined : `${ids}-guard`} />
            {guard === 'off' ? null : <Note id={`${ids}-guard`}>{rows.guard.notes[guard]}</Note>}
            {guard === 'strict' ? <Row {...each} id="leaves" label={rows.leaves.label} locked={locked('protection_limit')} value={now.protection_limit ?? DEFAULT_LIMIT} choices={list([...new Set([...LIMIT_OPTIONS, now.protection_limit ?? DEFAULT_LIMIT])].sort((a, b) => a - b), rows.leaves.some)} onChange={(value) => put({ protection_limit: value })} /> : null}
            <Row {...each} id="practice" label={rows.practice.label} value={now.offer_practice ? 'yes' : 'no'} choices={[{ value: 'no', words: rows.practice.no }, { value: 'yes', words: rows.practice.yes }]} onChange={(value) => put({ offer_practice: value === 'yes' })} />
            {now.offer_practice ? <Note>{rows.practice.note}</Note> : null}
          </div>
        ) : null}
      </details>
      {inPool > MAX_ITEMS && (own || !now.same_set) ? <Note>{rows.count.draw(now.item_count, inPool)}</Note> : null}
    </>
  );
}
