import { useEffect, useState, type ReactNode } from 'react';
import type { DocBlockType } from '../../../types/testDoc';
import { indexOfNumber, type Place, type SheetData } from '../../../types/sheet';
import { KIND_ORDER, KIND_WORDS, PART_ORDER, PART_WORDS, sheetWords } from '../copySheet';
import type { QuestionType } from '../copyStudio';
import { BlockIcon, QuestionIcon, uiIcon } from '../icons';
import { Menu, type MenuItem } from '../kit/Menu';
import { useSheet } from '../kit/useSheet';
import { createActs, topOf } from './acts';
import { pictureIcon } from './Picture';
import { useRoom, type MenuAsk } from './room';

/** Beside «Добавить вопрос после этого», as «Ctrl D» stands beside «Копия» (copySheet.ts foot.copyKeys). */
const AFTER_KEYS = 'Ctrl Enter';

const kinds = (act: (kind: QuestionType) => void, now?: QuestionType): MenuItem[] =>
  KIND_ORDER.map((kind) => ({ key: kind, words: KIND_WORDS[kind].name, note: KIND_WORDS[kind].does, icon: <QuestionIcon type={kind} />, ...(now ? { chosen: kind === now } : {}), act: () => act(kind) }));
const parts = (act: (type: Exclude<DocBlockType, 'question' | 'cover'>) => void): MenuItem[] =>
  PART_ORDER.map((type) => ({ key: type, words: PART_WORDS[type], icon: <BlockIcon type={type} />, act: () => act(type) }));

interface AddMenuProps {
  data: SheetData;
  place: Place;
  anchor: HTMLElement;
  phone: boolean;
  onClose: () => void;
  /** Where it goes; the end of the shown page when left out (the phone's own bar). */
  index?: number;
  only?: 'question' | 'part';
  /** An empty text that «/» was typed in: it gives its place. */
  instead?: string;
  /** A picture was added: its file is asked for in the same press. */
  onPicture?: (id: string) => void;
}
/** «Что добавить»: the nine kinds and the parts of a page. The bar of a phone opens the same one. */
export function AddMenu({ data, place, anchor, phone, onClose, index, only, instead, onPicture }: AddMenuProps) {
  const { add } = sheetWords(data.get().exam);
  const [acts] = useState(() => createActs(data, place));
  const at = () => {
    if (!instead) return index ?? acts.endOfPage();
    const here = acts.indexOf(instead);
    data.remove(instead);
    data.hush();
    return here;
  };
  const lists = [
    ...(only === 'part' ? [] : [kinds((kind) => acts.add(kind, at()))]),
    ...(only === 'question' ? [] : [parts((type) => { const id = acts.addPart(type, at()); if (id && type === 'image') onPicture?.(id); })]),
  ];
  return <Menu anchor={anchor} title={add.what} parts={lists} wide phone={phone} onClose={onClose} />;
}

/** «Место в тесте»: the number to stand at. For a long test, where dragging is far. */
function PlaceNumber({ id, onDone }: { id: string; onDone: () => void }) {
  const { data, acts, words: { foot } } = useRoom();
  const n = useSheet(data, (state) => state.numbers.get(id)) ?? 1;
  const all = useSheet(data, (state) => state.numbers.size);
  const [typed, setTyped] = useState(String(n));
  const go = () => {
    onDone();
    if (Number(typed)) acts.moveTo(id, indexOfNumber(data.get(), Number(typed)));
  };
  return (
    <div className="kw-place">
      <span>{foot.place}</span>
      <input inputMode="numeric" autoComplete="off" maxLength={4} aria-label={`${foot.placeLabel} ${foot.placeOf(all)}`} title={foot.placeOf(all)} value={typed} onFocus={(event) => event.target.select()} onChange={(event) => setTyped(event.target.value.replace(/\D/g, ''))} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); go(); } }} />
      <button type="button" className="sh-line" onClick={go}>{foot.placeDone}</button>
    </div>
  );
}

function QuestionMenu({ id, anchor, onClose }: { id: string; anchor: HTMLElement; onClose: () => void }) {
  const { data, acts, place, pictures, size, words: { foot, question: q } } = useRoom();
  const question = useSheet(data, (state) => state.questions.get(id));
  const oneByOne = useSheet(data, (state) => state.doc.layout === 'one_by_one');
  const top = useSheet(data, (state) => topOf(state.doc));
  const last = useSheet(data, (state) => state.doc.blocks.length - 1);
  if (!question) return null;
  const { kind, draft } = question;
  const at = acts.indexOf(id);
  const item = (key: string, words: string, act: () => void, more: Partial<MenuItem> = {}): MenuItem => ({ key, words, act, ...more });
  const newLine = () => {
    const stem = document.querySelector<HTMLTextAreaElement>(`[data-open][data-id="${id}"] [data-f="stem"]`);
    const caret = stem?.selectionStart ?? draft.stem.length;
    acts.write(id, 'stem', `${draft.stem.slice(0, caret)}\n${draft.stem.slice(caret)}`);
    place.open(id, 'stem', caret + 1);
  };
  const extra: MenuItem[] = !size.phone ? [] : [
    item('picture', foot.picture, () => pictures.pick({ kind: 'stem', blockId: id }), { icon: pictureIcon }),
    ...(draft.explanation === '' ? [item('why', foot.why, () => place.open(id, 'why'), { icon: <BlockIcon type="note" /> })] : []),
    item('line', foot.newLine, newLine, { icon: uiIcon('text') }),
  ];
  const switches: MenuItem[] = [
    // One question a screen: there is no going on without an answer or with it, so the switch would do nothing.
    ...(oneByOne ? [] : [item('required', foot.required, () => data.settings(id, { required: !question.required }), { note: foot.requiredNote, on: question.required })]),
    ...(kind === 'single' || kind === 'multiple' ? [item('keepOrder', foot.keepOrder, () => data.edit(id, (now) => ({ ...now, keepOrder: !now.keepOrder })), { on: draft.keepOrder })] : []),
    ...(kind === 'multiple' || kind === 'order' || kind === 'match' || kind === 'cloze' ? [item('partial', foot.partial, () => data.edit(id, (now) => ({ ...now, partial: !now.partial })), { on: Boolean(draft.partial) })] : []),
    item('code', foot.code, () => data.edit(id, (now) => ({ ...now, code: !now.code })), { note: foot.codeNote, on: draft.code }),
  ];
  const moves: MenuItem[] = [
    item('after', foot.addAfter, () => acts.next(id, true), size.phone ? { icon: uiIcon('plus') } : { keys: AFTER_KEYS }),
    ...(!size.phone ? [] : [
      item('up', foot.up, () => acts.step(id, -1), { icon: uiIcon('up'), off: at === top }),
      item('down', foot.down, () => acts.step(id, 1), { icon: uiIcon('down'), off: at === last }),
      item('copy', foot.copy, () => acts.copy(id), { icon: uiIcon('copy') }),
      item('remove', foot.remove, () => acts.remove(id), { icon: uiIcon('trash') }),
    ]),
  ];
  return <Menu anchor={anchor} title={q.no(data.get().numbers.get(id) ?? 1)} parts={[...(extra.length ? [extra] : []), switches, <PlaceNumber key="place" id={id} onDone={onClose} />, moves]} phone={size.phone} onClose={onClose} />;
}

/** The menu that is open, if one is. Its button is told so, and stays in sight while it is. */
export function Menus({ hear }: { hear: (open: (ask: MenuAsk) => void) => void }): ReactNode {
  const { data, place, acts, size, pictures, words: { foot } } = useRoom();
  const [ask, setAsk] = useState<MenuAsk | null>(null);
  useEffect(() => hear(setAsk), [hear]);
  const anchor = ask?.anchor;
  useEffect(() => {
    if (!anchor) return undefined;
    anchor.setAttribute('aria-expanded', 'true');
    // The menu is drawn unseen until it is measured, and what is unseen takes no focus: it gets it right after.
    queueMicrotask(() => {
      const menu = document.querySelector('[role="menu"]');
      if (menu && !menu.contains(document.activeElement)) (menu.querySelector<HTMLElement>('[aria-checked="true"][role="menuitemradio"]') ?? menu.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)'))?.focus({ preventScroll: true });
    });
    return () => anchor.removeAttribute('aria-expanded');
  }, [anchor]);
  if (!ask) return null;
  const close = () => setAsk(null);
  if (ask.kind === 'add') {
    return <AddMenu data={data} place={place} anchor={ask.anchor} phone={size.phone} onClose={close} index={ask.index} only={ask.only} instead={ask.instead} onPicture={(blockId) => pictures.pick({ kind: 'image', blockId })} />;
  }
  if (ask.kind === 'question') return <QuestionMenu id={ask.id} anchor={ask.anchor} onClose={close} />;
  return <Menu anchor={ask.anchor} title={foot.kind} parts={[kinds((kind) => acts.turn(ask.id, kind), data.get().questions.get(ask.id)?.kind)]} wide phone={size.phone} onClose={close} />;
}
