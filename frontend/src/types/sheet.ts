/**
 * What the sheet of the new constructor asks from the data and gets back (konstr/DESIGN.md §2, §8; konstr/server.md).
 * One interface, two makers: the studio's data over the same page document and the same rows (components/studio/
 * useSheetData.ts) and the fake of the tests (components/studio/testkit/fakeSheet.ts). The sheet, its contents, the look
 * and the frame know only this file, so none of them waits for the other.
 *
 * The page is still TestDoc and a question is still a row of test_items. What is new is what stands between them: the
 * words of a question live here as a draft from the first letter, and reach the row only when the server takes them.
 */
import type { TextResult } from '../lib/studio/textFormat';
import type { TemplateId } from '../lib/studio/templates';
import type { Fix } from '../lib/studio/checker';
import type { Draft } from '../components/containers/keys/editorModel';
import type { QuestionType } from '../components/studio/copyStudio';
import type { PictureTarget, UploadStage } from '../components/studio/pictures';
import type { ItemInput, TestItem, Uuid } from './container';
import type { AskAbout, ClosedAbout, ItemPeople } from './itemRule';
import type { ItemPercent } from './quiz';
import type { CoverBlock, DocBlock, DocBlockType, QuestionBlock, TestDoc } from './testDoc';

// ─────────────────────────────────────────────── a question

/** What only one kind of a question holds; a kind left behind keeps it, so that going back finds every word and mark. */
export type KindWords = Pick<
  Draft,
  'keepOrder' | 'short' | 'options' | 'correct' | 'multiple' | 'forms' | 'kind' | 'numbers' | 'tolerance' | 'unit' | 'rights' | 'extras' | 'gaps' | 'materialIds' | 'partial'
> & { trueFalse?: boolean };
/** One answer and several answers share their options. */
export type KindFamily = 'choice' | Exclude<QuestionType, 'single' | 'multiple'>;

/** The editor's draft (editorModel.ts) and the two things the sheet has to remember on top of it. */
export interface SheetDraft extends Draft {
  /** «Верно / неверно». Said outright: two options that happen to read so may be a question still being typed. */
  trueFalse?: boolean;
  /** What the other kinds of this question held. Never sent: the row takes only the present kind. */
  aside?: Partial<Record<KindFamily, KindWords>>;
}

/**
 * A field one writes in: `data-f` in the page, the place of the caret, the key of a step of the history. The head's are
 * 'title' and 'sub'; a part's words are 'text', a page's name 'ptitle', a video's address 'url'.
 */
export type SheetField =
  | 'stem' | 'why' | 'num' | 'tol' | 'unit'
  | `opt:${number}` | `form:${number}` | `item:${number}` | `left:${number}` | `right:${number}` | `extra:${number}` | `gap:${number}`
  | 'points'
  | 'title' | 'sub'
  | 'text' | 'ptitle' | 'caption' | 'url';

/** What a question still lacks (the words: copySheet.ts lackWords, lackAct). `refused:`: a limit of the server's. */
export type Lack =
  | 'stem' | 'statement' | 'options' | 'answer' | 'number' | 'items' | 'pairs' | 'pair' | 'gaps'
  | `gap:${number}`
  | `refused:${string}`;

/**
 * What waits under a question. The server decides (public.item_change_verdict); these are its answers with their numbers.
 * `ask` waits for a yes, `closed` has already been taken back and says why, `changed` is another tab's work.
 */
export type SheetHold =
  | ({ status: 'ask'; what: AskAbout | 'delete' } & ItemPeople)
  | ({ status: 'closed'; what: Exclude<ClosedAbout, 'no_key'> | 'delete'; chosen: number } & ItemPeople)
  | { status: 'changed'; theirs: SheetDraft };

/** One question as the sheet draws it. The same object until something of it changes: a memo needs no more. */
export interface SheetQuestion {
  /** The block's id. */
  id: string;
  /** Its row, once the server has one. */
  itemId: Uuid | null;
  kind: QuestionType;
  draft: SheetDraft;
  points: number;
  required: boolean;
  lack: Lack | null;
  people: ItemPeople;
  /** How many answered it right, over the links of this test; null while nobody has. */
  percent: ItemPercent | null;
  hold: SheetHold | null;
  /** Pupils see an earlier, complete version of it: this one is not finished, or waits for a yes. */
  behind: boolean;
}

// ─────────────────────────────────────────────── the page

/** The line under the name. It never says «сохранено» of something the server does not have. */
export type SaveLine =
  | { kind: 'empty' }
  | { kind: 'saving' }
  /** `at`: '14:32', or null for a test that has only been opened. */
  | { kind: 'saved'; at: string | null }
  | { kind: 'offline' }
  /** The first question that waits for its author; pressing the line opens it. */
  | { kind: 'waits'; id: string; n: number; what: AskAbout | 'changed' }
  | { kind: 'failed'; message: string }
  /** The page itself was changed in another tab and the two could not be put together. */
  | { kind: 'stale' };

/** How «Сохранить» ended; `waits` names the question to open. */
export type SaveOutcome = { kind: 'saved' } | { kind: 'waits'; id: string } | { kind: 'offline' } | { kind: 'failed'; message: string } | { kind: 'stale' };

/** The line at the bottom. `back`: with «Вернуть», which is undo. `stay`: until the next one («Читаем вопросы…»). */
export interface SheetToast {
  id: number;
  words: string;
  back: boolean;
  stay: boolean;
}

/** Something was not put on the page: it holds 400 blocks, the test 2100, or two pages would pass 400 together. */
export type SheetFull = { kind: 'page'; index: number } | { kind: 'test' } | { kind: 'join' } | { kind: 'move' };

export interface SheetState {
  testId: Uuid;
  /** «Экзамен» and «участник» instead of «тест» and «ученик». */
  exam: boolean;
  /** The name in the lists when it is another one, else null. */
  listName: string | null;
  /**
   * The page. A question block without a row yet holds the ref 'q:' + its id (newRef). The title is '' until it is
   * written: «Новый тест» is what the server gets, not what the field holds.
   */
  doc: TestDoc;
  /** By block id. */
  questions: ReadonlyMap<string, SheetQuestion>;
  /** The number of a question by block id: 1.. over the whole test. */
  numbers: ReadonlyMap<string, number>;
  /** How many people write the test now, by any link. */
  writing: number;
  /** How many subjects the test has: from two on «Страница на каждый предмет» is offered. */
  subjects: number;
  save: SaveLine;
  canUndo: boolean;
  canRedo: boolean;
  toast: SheetToast | null;
  /** Read out, never shown. */
  said: string;
  full: SheetFull | null;
}

/** The head of the sheet: the name, the line under it, the cover's picture (sheetModel.ts headOf). */
export interface SheetHead {
  title: string;
  sub: string;
  image: string | null;
  /** The cover block the head stands for: it is not drawn once more among the parts. */
  cover: CoverBlock | null;
}

/** A page of the test and the questions of it, for the reader of the document (a preview, the check, «Править текстом»). */
export interface SheetPage {
  doc: TestDoc;
  items: TestItem[];
}

/** What a change of a question would do there, asked before the press: the reasons a button can know in advance. */
export type MayWhat = 'kind' | 'added' | 'removed' | 'count' | 'moved';

/** Ready questions that were put on the sheet: their blocks, and those of them without an answer. */
export interface ReadyAdded {
  ids: string[];
  bare: string[];
}

/** «Править текстом» before it is applied: nothing has been changed yet. */
export interface TextPlan {
  result: TextResult;
  /** Not possible while there are such: the number of the question and why. */
  closed: Array<{ n: number; hold: Extract<SheetHold, { status: 'closed' }>; kind: QuestionType }>;
  /** Questions that go, by number, and the most people who answered one of them. */
  removed: number[];
  removedAnswered: number;
  /** New right answers to confirm on the sheet, by number. */
  asks: number[];
}

// ─────────────────────────────────────────────── the data

/**
 * Everything the screen may ask. All acts answer at once and never throw: what the server says later comes as a new
 * state. One act is one step of the history (typing in one field within a second is one step too).
 */
export interface SheetData {
  /** The same object until something changes. */
  get: () => SheetState;
  subscribe: (heard: () => void) => () => void;

  // — writing —
  /**
   * A change of a question's draft. With `field`: words typed there; they go to the server two seconds after the last
   * one or when the field is left. Without: a press, a whole change, which goes at once.
   */
  edit: (id: string, change: (draft: SheetDraft) => SheetDraft, field?: SheetField) => void;
  /** A field was left: what was typed there is judged now, unless something was typed since. */
  leaveField: (id: string) => void;
  /** A question was left: its empty lines go, a new one becomes a row. The place store calls it; a screen need not. */
  leave: (id: string) => void;
  settings: (id: string, patch: Partial<Pick<QuestionBlock, 'points' | 'required'>>, field?: SheetField) => void;
  /** Another part of the page (a heading, a text…), or a page's name. */
  setPart: (block: Exclude<DocBlock, QuestionBlock>, field?: SheetField) => void;
  setHead: (patch: Partial<Pick<SheetHead, 'title' | 'sub' | 'image'>>, field?: SheetField) => void;
  /** The theme, the layout, the words after the test. `key`: typing in one field is one step. */
  change: (change: (doc: TestDoc) => TestDoc, key?: string | null) => void;
  /** «Назвать так же»: the lists take the page's name. */
  nameInList: () => void;

  // — order —
  /** An empty question of that kind at `index` of the blocks. Null: no room (`full` says why). No network is waited for. */
  addQuestion: (kind: QuestionType, index: number) => string | null;
  addPart: (type: Exclude<DocBlockType, 'question' | 'cover'>, index: number) => string | null;
  /** Pasted or made questions; `instead` is an empty question that gives them its place. Null: no room for them. */
  addReady: (inputs: readonly ItemInput[], index: number, instead?: string | null) => ReadyAdded | null;
  /** A ready example: an empty test becomes it, a written one gets it at the end. */
  addTemplate: (id: TemplateId) => ReadyAdded | null;
  copy: (id: string) => string | null;
  /** A question with people gets a hold (ask or closed) and stays; anything else goes, with «Вернуть». */
  remove: (id: string) => void;
  /** Puts the block at `index` of the blocks left without it. False: it stays (`full` says why). */
  move: (id: string, index: number) => boolean;
  /** The number of pages put in, or null when the test has no room for them. */
  bySubject: () => number | null;
  clearFull: () => void;

  // — the rule —
  /** False: the change is closed, the reason stands under the question, nothing was touched. `line`: the option it is about. */
  may: (id: string, what: MayWhat, line?: number) => boolean;
  /** The yes or the no of an ask. A no puts back only what was asked about: words typed since stay. */
  answer: (id: string, yes: boolean) => void;
  /** «Оставить моё» or «Взять оттуда». */
  resolve: (id: string, whose: 'mine' | 'theirs') => void;
  /** «Понятно». */
  dismiss: (id: string) => void;
  /** Reads who writes and who has answered again (before «Править текстом»; the data itself does it once a minute). */
  refreshPeople: () => Promise<void>;

  // — the history and the server —
  undo: () => void;
  redo: () => void;
  /** The id of the test, for what is kept under it; a test that is not on the server yet is made first. */
  ownId: () => Promise<Uuid>;
  /** How many whole questions the server has, by subject in the order of the test. */
  subjects: () => SheetSubject[];
  /** Sends everything now. Never says a yes for the author. */
  save: () => Promise<SaveOutcome>;
  /** After `stale`: the page as the other tab left it. */
  reload: () => void;

  // — reading the test —
  /** What a pupil gets now: complete questions, and the last complete version of the rest. The same object while nothing changed. */
  seen: () => SheetPage;
  /** What stands on the sheet, finished or not. */
  written: () => SheetPage;
  fix: (fix: Fix) => void;
  planText: (result: TextResult) => TextPlan;
  applyText: (plan: TextPlan) => void;

  // — words —
  tell: (words: string, more?: { back?: boolean; stay?: boolean }) => void;
  hush: () => void;
  say: (words: string) => void;
}

export interface SheetSubject {
  id: Uuid;
  title: string;
  ready: number;
}

/** What useSheetData(containerId) gives the frame. `gone`: no such test, or it is not this person's to change. */
export interface SheetLoad {
  phase: 'loading' | 'ready' | 'error' | 'gone';
  /** With 'error': the words of the server's refusal. */
  error: string | null;
  /** With 'ready'. One object for the life of the page. */
  data: SheetData | null;
  again: () => void;
}

// ─────────────────────────────────────────────── what the frame hands to the sheet

/** A picture of a question lives in the private bucket, a picture of the page in the public one; the button is the same. */
export type SheetPictureTarget = PictureTarget | { kind: 'stem'; blockId: string } | { kind: 'option'; blockId: string; index: number };
export const pictureKey = (target: SheetPictureTarget): string =>
  target.kind === 'background' ? 'background'
  : target.kind === 'band' ? `band:${target.index}`
  : target.kind === 'option' ? `option:${target.blockId}:${target.index}`
  : `${target.kind}:${target.blockId}`;

/** A picture on its way: what is being done, or the words why it did not go and the file to try again. */
export type PictureNote = { stage: UploadStage; url: string } | { failed: string; url: string | null; again: () => void };

/** The pictures of the whole constructor: one uploader for the sheet and the look (components/studio/look/usePictures.ts). */
export interface SheetPictures {
  /** By pictureKey. */
  get: () => ReadonlyMap<string, PictureNote>;
  subscribe: (heard: () => void) => () => void;
  /** Opens the files (on a phone the photos) for this place. */
  pick: (target: SheetPictureTarget) => void;
  /** A file dropped or pasted there. */
  take: (target: SheetPictureTarget, file: Blob) => void;
  /** The address of a stored picture to draw now, or null while it is read. */
  urlOf: (path: string) => string | null;
}

/** Pasted text read as questions (components/studio/frame/readPaste.ts). `skipped`: lines that are no question, said by name. */
export interface PasteRead {
  made: ItemInput[];
  bare: number;
  skipped: string[];
}

/** The dialogs around the sheet. The frame makes them; the sheet only opens them. */
export interface SheetTools {
  /** «Вставить готовые вопросы», with a text that could not be read as it was pasted. */
  openPaste: (text?: string) => void;
  /** «Взять готовый пример», under the button that was pressed. */
  openExamples: (anchor: HTMLElement) => void;
  /** «Meldy составит вопросы». */
  openLecture: () => void;
}

// ─────────────────────────────────────────────── the contents

export type ContentsRow =
  | { kind: 'page'; page: number; title: string; questions: number; shut: boolean }
  | { kind: 'heading'; id: string; words: string }
  | { kind: 'question'; id: string; n: number; words: string; lack: Lack | null };

// ─────────────────────────────────────────────── where the person is

/** `send`: «Отправить», which has an address of its own (/exams/c/:id/send). */
export type SheetTab = 'write' | 'look' | 'text' | 'send';
export interface Caret {
  id: string;
  /** 'frame': the question as a whole, no caret. */
  field: SheetField | 'frame';
  at: 'start' | 'end' | 'all' | number;
}
export interface PlaceState {
  tab: SheetTab;
  /** The open question or part. */
  open: string | null;
  /** The one last looked at: the contents mark it, the preview opens on it. */
  at: string | null;
  /** The page shown, from 0, when the test is shown a page at a time (sheetModel.ts sheetPages). */
  page: number;
  /** Null: by the size of the test and of the window. */
  contents: boolean | null;
  /** The scroll of the sheet when it was left for another tab. */
  scroll: number;
  /** Where the caret goes next; the sheet takes it once it has drawn (takeCaret). */
  caret: Caret | null;
  /** Counts the times a waiting question was asked for: its box flashes. */
  flash: number;
}

export interface Place {
  get: () => PlaceState;
  subscribe: (heard: () => void) => () => void;
  /** Opens a question or a part, or closes the open one (null). Without a field: the question as a whole. */
  open: (id: string | null, field?: SheetField, at?: Caret['at']) => void;
  /** The same from anywhere: the sheet, its page, the question. */
  goTo: (id: string, field?: SheetField, at?: Caret['at']) => void;
  /** To the question that waits for an answer; its box flashes. */
  ask: (id: string) => void;
  tab: (tab: SheetTab) => void;
  page: (page: number) => void;
  contents: (open: boolean) => void;
  /** The scroll as it is left for another tab. */
  scrolled: (top: number, at: string | null) => void;
  /** Where the caret goes, once: the sheet asks after it has drawn. */
  takeCaret: () => Caret | null;
}

// ─────────────────────────────────────────────── the window

/** The widths the layout changes at (DESIGN §4). The CSS files repeat them: a media query cannot read a constant. */
export const SHEET_WIDTHS = { phone: 960, send: 1080, view: 1100, wide: 1200 } as const;

/** `phone`: two lines of the bar, the bar at the bottom, everything one under another. */
export interface SheetSize {
  phone: boolean;
  /** «Посмотреть» fits into the bar. */
  view: boolean;
  /** «Отправить ученикам» in full, and the contents beside the sheet instead of over it. */
  wide: boolean;
}
export const sheetSize = (width: number): SheetSize => ({ phone: width < SHEET_WIDTHS.phone, view: width >= SHEET_WIDTHS.view, wide: width >= SHEET_WIDTHS.wide });

// ─────────────────────────────────────────────── who gets what

/** components/studio/write/Page.tsx: the sheet with everything that scrolls with it. */
export interface PageProps {
  data: SheetData;
  place: Place;
  tools: SheetTools;
  pictures: SheetPictures;
  size: SheetSize;
}
/** components/studio/contents/Contents.tsx: the column, or its button while it is away. */
export interface ContentsProps {
  data: SheetData;
  place: Place;
  size: SheetSize;
}
/** components/studio/look/Look.tsx: «Оформление». */
export interface LookProps {
  data: SheetData;
  place: Place;
  pictures: SheetPictures;
  size: SheetSize;
}
/** components/studio/look/View.tsx: «Посмотреть», the test as its pupil has it, opened on the question `at`. */
export interface ViewProps {
  data: SheetData;
  at: string | null;
  onClose: () => void;
}

// ─────────────────────────────────────────────── small helpers

export const NOBODY: ItemPeople = { shown: 0, answered: 0, writing: 0, members: 0 };

/** The ref of a question that has no row yet: container_items_add takes the same one twice and makes one row. */
export const newRef = (blockId: string): string => `q:${blockId}`;
export const isNewRef = (itemId: string): boolean => itemId.startsWith('q:');

/** What the question waits for before it is saved. A closed change was taken back already, a deletion holds nothing. */
export const waitsFor = (hold: SheetHold | null): AskAbout | 'changed' | null =>
  hold?.status === 'changed' ? 'changed' : hold?.status === 'ask' && hold.what !== 'delete' ? hold.what : null;

/** Where a question goes to stand at the place of question `n` (from 1; past the end: the last place). */
export function indexOfNumber(state: Pick<SheetState, 'doc' | 'numbers'>, n: number): number {
  const goal = Math.max(1, Math.min(state.numbers.size, Math.round(n) || 1));
  return state.doc.blocks.findIndex((block) => state.numbers.get(block.id) === goal);
}
