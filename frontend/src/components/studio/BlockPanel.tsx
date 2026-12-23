import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { typingKey } from '../../lib/studio/history';
import { POINTS_MAX, replaceBlock } from '../../lib/studio/doc';
import { DRAFT_WORDS } from '../../lib/studio/sampleWords';
import { cleanVideoUrl } from '../../lib/studio/video';
import { DOC_TITLE_MAX, type DocBlock, type DocLayout } from '../../types/testDoc';
import QuestionEditor, { type EditorHandle } from '../containers/keys/QuestionEditor';
import { draftChanged, draftOf, patchOf, type Draft } from '../containers/keys/editorModel';
import { errorText, KEYS } from '../containers/copyImport';
import { typeOf } from '../test/buildModel';
import { BUILD } from '../test/copyTest';
import type { CanvasStore } from './canvasStore';
import Choice from './Choice';
import { STUDIO } from './copyStudio';
import { BlockIcon, QuestionIcon } from './icons';
import PictureField from './PictureField';
import { UnsavedContext, useUnsaved } from './unsaved';
import type { Studio } from './useStudio';
import type { SideApi } from './Workspace';

/**
 * «Блок» of the settings (spec §47.6 «Справа — свойства выбранного блока»): the selected block's settings — the
 * alignment of a cover and a text, a heading's size, a picture (the author's own first) and its width, a video's
 * link, a note's tone, a page's name; for a question the editor of «Вопросы и ключи» (saved into test_items, as
 * there) with «Баллы» and «Обязательный». With nothing selected: the page's name for the participants and how they go
 * through it. «Страница на каждый предмет» stands under those, and under a «Новая страница»'s name, when the test's
 * questions come from two subjects or more (owner, 2026-11-05: the pages of an exam of four subjects).
 */

export const LAYOUT_OPTIONS = (['one_by_one', 'one_page', 'pages'] as DocLayout[]).map((value) => ({ value, label: STUDIO.layouts[value], hint: STUDIO.layoutHints[value] }));

/**
 * «Страница на каждый предмет»: a page break before each subject of the test (useStudio bySubject — nothing moves, one
 * step of Ctrl+Z); what it did is said under it for a while.
 */
function BySubject({ studio }: { studio: Studio }) {
  const { doc, rows } = studio;
  const subjects = useMemo(() => {
    const seen = new Set<string>();
    for (const block of doc.blocks) {
      const row = block.type === 'question' ? rows.get(block.item_id) : undefined;
      if (row) seen.add(row.subject_id);
    }
    return seen.size;
  }, [doc.blocks, rows]);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return undefined;
    const timer = window.setTimeout(() => setDone(null), 8000);
    return () => window.clearTimeout(timer);
  }, [done]);
  const id = useId();
  if (subjects < 2) return null;
  return (
    <div className="st-group st-bysubject">
      <button
        type="button"
        className="sf-secondary st-bysubject-btn"
        aria-describedby={`${id}-hint`}
        onClick={() => {
          const added = studio.bySubject();
          setDone(added === null ? STUDIO.full : STUDIO.bySubjectDone(added));
        }}
      >
        {STUDIO.bySubject}
      </button>
      <p className="st-field-hint" id={`${id}-hint`} role="status">
        {done ?? STUDIO.bySubjectHint}
      </p>
    </div>
  );
}

function PageSettings({ studio }: { studio: Studio }) {
  const id = useId();
  const { doc } = studio;
  return (
    <div className="st-panel-body">
      <p className="st-lead">{STUDIO.nothingSelected}</p>
      <h3 className="st-panel-h">{STUDIO.pageSettings}</h3>
      <div className="st-group">
        <label className="st-field-label" htmlFor={id}>
          {STUDIO.pageTitle}
        </label>
        <input
          id={id}
          className="st-input"
          value={doc.title}
          maxLength={DOC_TITLE_MAX}
          aria-describedby={`${id}-hint`}
          onChange={(event) => studio.change((current) => ({ ...current, title: event.target.value.replace(/\s*\n\s*/g, ' ') }), typingKey('doc', 'title'))}
        />
        <p className="st-field-hint" id={`${id}-hint`}>
          {STUDIO.pageTitleHint}
        </p>
      </div>
      <Choice label={STUDIO.layout} options={LAYOUT_OPTIONS} value={doc.layout} wide onChange={(layout) => studio.change((current) => ({ ...current, layout }))} />
      <BySubject studio={studio} />
    </div>
  );
}

function PointsField({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const bad = !/^\d{1,3}$/.test(text.trim()) || Number(text) < 1 || Number(text) > POINTS_MAX;
  return (
    <div className="st-points">
      <label className="st-field-label" htmlFor={id}>
        {STUDIO.pointsLabel}
      </label>
      <div className="st-stepper">
        <button type="button" className="st-step" aria-label={STUDIO.pointsLess} disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))}>
          −
        </button>
        <input
          id={id}
          className="st-input st-input-num"
          inputMode="numeric"
          value={text}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-hint`}
          onChange={(event) => {
            const next = event.target.value.replace(/[^\d]/g, '').slice(0, 3);
            setText(next);
            const n = Number(next);
            if (next && n >= 1 && n <= POINTS_MAX) onChange(n);
          }}
          onBlur={() => setText(String(value))}
        />
        <button type="button" className="st-step" aria-label={STUDIO.pointsMore} disabled={value >= POINTS_MAX} onClick={() => onChange(Math.min(POINTS_MAX, value + 1))}>
          +
        </button>
      </div>
      <p className="sr-only" id={`${id}-hint`}>
        {STUDIO.pointsHint}
      </p>
    </div>
  );
}

/** «Ссылка на видео»: the link as the page keeps it; a link the page cannot show is said and not taken. */
function VideoLinkField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(value);
    setBad(false);
  }, [value]);
  const take = (raw: string) => {
    if (raw.trim() === value) return;
    const url = cleanVideoUrl(raw);
    setBad(!url);
    if (url) onChange(url);
  };
  return (
    <div className="st-group">
      <label className="st-field-label" htmlFor={id}>
        {STUDIO.videoLink}
      </label>
      <input
        id={id}
        className="st-input"
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder={STUDIO.videoPlaceholder}
        value={text}
        aria-invalid={bad || undefined}
        aria-describedby={`${id}-hint${bad ? ` ${id}-bad` : ''}`}
        onChange={(event) => {
          setText(event.target.value);
          if (bad) setBad(false);
        }}
        onBlur={() => take(text)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          take(text);
        }}
      />
      <p className="st-field-hint" id={`${id}-hint`}>
        {STUDIO.videoHint}
      </p>
      {bad ? (
        <p className="st-note" data-bad="" id={`${id}-bad`} role="alert">
          {STUDIO.videoBad}
        </p>
      ) : null}
    </div>
  );
}

/** The cursor in the question's text: after its words, or over the palette's words of a new question (typing replaces them). */
function writeStem(panel: HTMLElement | null) {
  const stem = panel?.querySelector<HTMLTextAreaElement>('.qe-stem');
  if (!stem) return;
  // A text with gaps starts with «Новый вопрос ___»: its gap stays.
  const words = stem.value.replace(/ ___$/, '');
  const sample = words === DRAFT_WORDS.stem || words === DRAFT_WORDS.statement;
  stem.focus();
  stem.setSelectionRange(sample ? 0 : stem.value.length, sample ? words.length : stem.value.length);
}

interface QuestionPanelProps {
  studio: Studio;
  /** The canvas's facts: whether this question's text is to take the cursor. */
  canvas: CanvasStore;
  block: DocBlock & { type: 'question' };
  number: number;
  containerId: string;
  group: boolean;
  onDirty: (dirty: boolean) => void;
  unsaved: string | null;
  onDiscard: () => void;
  onSaved: () => void;
  savedLine: (itemId: string, revChanged: boolean) => string;
}

function QuestionPanel({ studio, canvas, block, number, containerId, group, onDirty, unsaved, onDiscard, onSaved, savedLine }: QuestionPanelProps) {
  const item = studio.rows.get(block.item_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [dirty, setDirty] = useState(false);
  const handle = useRef<EditorHandle>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Asked to take the cursor (canvasStore `write`): at once when the settings show this question already, as they are
  // drawn when they open for it — before the browser puts in the letter just pressed.
  const present = Boolean(item);
  useLayoutEffect(() => {
    if (!present) return undefined;
    const take = () => {
      if (canvas.get().write !== block.id) return;
      canvas.set({ write: null });
      writeStem(boxRef.current);
    };
    take();
    return canvas.subscribe(take);
  }, [canvas, block.id, present]);
  // The page's «Сохранить», Ctrl+S and «Сохранить и выйти» reach this editor while it holds changes.
  useUnsaved('canvas', dirty && Boolean(item), 'question', number, busy, () => handle.current?.save() ?? Promise.resolve(true));
  // The draft outlives this panel while it differs from the question: the settings move between the right column and
  // a phone's sheet when the window narrows or a tablet turns, and the editor mounted there takes it back.
  const store = useContext(UnsavedContext);
  const keptKey = item ? `draft:${item.id}` : '';
  const stamp = useMemo(() => (item ? JSON.stringify(draftOf(item)) : ''), [item]);
  const [kept] = useState(() => {
    const entry = keptKey ? (store?.kept(keptKey) as { stamp: string; draft: Draft } | undefined) : undefined;
    return entry && entry.stamp === stamp ? entry.draft : null;
  });
  const forget = () => {
    if (keptKey) store?.keep(keptKey, null);
  };
  useEffect(() => {
    setError(null);
    setNote(null);
  }, [block.id]);
  if (!item) return <p className="st-lead">{STUDIO.gone}</p>;
  const type = typeOf(item);
  const save = async (draft: Draft): Promise<boolean> => {
    const patch = patchOf(item, draft);
    if (!patch) {
      forget();
      onSaved();
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await studio.patchRow(item.id, patch);
      forget();
      // «Счёт… начнётся заново» only where somebody's answers were counted (useSavedLine); otherwise the studio's words.
      const line = savedLine(item.id, result.rev_changed);
      setNote(line === KEYS.edited ? STUDIO.editorSaved : line);
      onSaved();
      return true;
    } catch (caught) {
      setError(errorText(caught));
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** Typed in, or changed: Ctrl+Z here is the field's own from now on (canvasStore `fresh`). */
  const touched = () => {
    if (canvas.get().fresh === block.id) canvas.set({ fresh: null });
  };
  const set = (patch: Partial<typeof block>, field: string) => studio.change((current) => replaceBlock(current, { ...block, ...patch }), typingKey(block.id, field));
  return (
    <div className="st-panel-body st-question" ref={boxRef} onInput={touched}>
      <div className="st-q-extra">
        <PointsField value={block.points} onChange={(points) => set({ points }, 'points')} />
        <label className="st-switch">
          <input type="checkbox" checked={block.required} onChange={(event) => set({ required: event.target.checked }, 'required')} />
          <span className="st-switch-track" aria-hidden="true" />
          <span className="st-switch-words">
            <span className="st-switch-label">{STUDIO.requiredLabel}</span>
            <span className="st-field-hint">{STUDIO.requiredHint}</span>
          </span>
        </label>
      </div>
      <QuestionEditor
        key={`${item.id}:${round}`}
        containerId={containerId}
        item={item}
        context={STUDIO.editorContext(number, BUILD.types[type])}
        group={group}
        busy={busy}
        error={error}
        trueFalse={type === 'truefalse'}
        noKeyNote={BUILD.noKey}
        onDirty={(next) => {
          if (next) touched();
          setDirty(next);
          onDirty(next);
        }}
        unsaved={unsaved}
        onDiscard={() => {
          forget();
          setRound((n) => n + 1);
          onDiscard();
        }}
        onSave={save}
        onCancel={() => {
          forget();
          setRound((n) => n + 1);
        }}
        handle={handle}
        initialDraft={round === 0 ? kept : null}
        onDraft={(draft) => store?.keep(keptKey, draftChanged(item, draft) ? { stamp, draft } : null)}
      />
      {note ? (
        <p className="st-note" role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}

export interface BlockPanelProps {
  studio: Studio;
  selected: string | null;
  store: CanvasStore;
  containerId: string;
  group: boolean;
  api: SideApi;
  numbers: ReadonlyMap<string, number>;
  onDirty: (dirty: boolean) => void;
  unsaved: string | null;
  onDiscard: () => void;
  onSaved: () => void;
  savedLine: (itemId: string, revChanged: boolean) => string;
}

export default function BlockPanel({ studio, selected, store, containerId, group, api, numbers, onDirty, unsaved, onDiscard, onSaved, savedLine }: BlockPanelProps) {
  const { doc } = studio;
  const at = selected ? doc.blocks.findIndex((block) => block.id === selected) : -1;
  const block = at >= 0 ? doc.blocks[at] : null;
  if (!block) return <PageSettings studio={studio} />;

  const set = (next: DocBlock, field: string | null = null) => studio.change((current) => replaceBlock(current, next), field ? typingKey(block.id, field) : null);
  const item = block.type === 'question' ? studio.rows.get(block.item_id) : undefined;
  const title = block.type === 'question' ? STUDIO.questionNo(numbers.get(block.id) ?? 0) : STUDIO.types[block.type];

  return (
    <div className="st-block-panel">
      <header className="st-panel-head">
        <span className="st-panel-ico" aria-hidden="true">
          {block.type === 'question' ? item ? <QuestionIcon type={typeOf(item)} /> : null : <BlockIcon type={block.type} />}
        </span>
        <div>
          <h3 className="st-panel-h">{title}</h3>
          <p className="st-panel-sub">{`Блок ${at + 1} из ${doc.blocks.length}`}</p>
        </div>
      </header>

      {block.type === 'question' ? (
        <QuestionPanel
          key={block.id}
          studio={studio}
          canvas={store}
          block={block}
          number={numbers.get(block.id) ?? 0}
          containerId={containerId}
          group={group}
          onDirty={onDirty}
          unsaved={unsaved}
          onDiscard={onDiscard}
          onSaved={onSaved}
          savedLine={savedLine}
        />
      ) : (
        <div className="st-panel-body">
          {block.type === 'cover' ? (
            <>
              <PictureField label={STUDIO.picture} path={block.image} target={{ kind: 'cover', blockId: block.id }} api={api} presets="cover" onRemove={() => set({ ...block, image: null })} />
              <Choice label={STUDIO.align} options={[{ value: 'left', label: STUDIO.aligns.left }, { value: 'center', label: STUDIO.aligns.center }]} value={block.align} onChange={(align) => set({ ...block, align })} />
            </>
          ) : null}
          {block.type === 'heading' ? (
            <Choice label={STUDIO.size} options={[{ value: 'l', label: STUDIO.sizes.l }, { value: 'm', label: STUDIO.sizes.m }]} value={block.size} onChange={(size) => set({ ...block, size })} />
          ) : null}
          {block.type === 'text' ? (
            <Choice label={STUDIO.align} options={[{ value: 'left', label: STUDIO.aligns.left }, { value: 'center', label: STUDIO.aligns.center }]} value={block.align} onChange={(align) => set({ ...block, align })} />
          ) : null}
          {block.type === 'image' ? (
            <>
              <PictureField label={STUDIO.picture} path={block.path || null} target={{ kind: 'image', blockId: block.id }} api={api} />
              <Choice
                label={STUDIO.width}
                options={[
                  { value: 'narrow', label: STUDIO.widths.narrow },
                  { value: 'wide', label: STUDIO.widths.wide },
                  { value: 'full', label: STUDIO.widths.full },
                ]}
                value={block.width}
                onChange={(width) => set({ ...block, width })}
              />
            </>
          ) : null}
          {block.type === 'video' ? <VideoLinkField key={block.id} value={block.url} onChange={(url) => set({ ...block, url }, 'url')} /> : null}
          {block.type === 'note' ? (
            <Choice
              label={STUDIO.tone}
              options={[
                { value: 'info', label: STUDIO.tones.info },
                { value: 'tip', label: STUDIO.tones.tip },
                { value: 'warn', label: STUDIO.tones.warn },
              ]}
              value={block.tone}
              onChange={(tone) => set({ ...block, tone })}
            />
          ) : null}
          {block.type === 'page' ? (
            <label className="st-label-block">
              <span className="st-field-label">{STUDIO.pageBlockTitle}</span>
              <input className="st-input" value={block.title} maxLength={DOC_TITLE_MAX} onChange={(event) => set({ ...block, title: event.target.value.replace(/\s*\n\s*/g, ' ') }, 'title')} />
            </label>
          ) : null}
          {block.type === 'page' ? <BySubject studio={studio} /> : null}
          <p className="st-panel-foot">
            <button type="button" className="sf-link" data-muted="" onClick={() => api.removeBlock(block.id)}>
              {STUDIO.remove}
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
