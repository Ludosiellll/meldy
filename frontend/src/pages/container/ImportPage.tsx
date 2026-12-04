import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { TICKETS_EDITOR_PATH } from '../../lib/exams/written';
import { useAuth } from '../../hooks/useAuth';
import { deferGuideOnce } from '../../components/guide/guideLater';
import { useContainerData, useContainersOverview } from '../../lib/containers/hooks';
import { loadOralPlanItems } from '../../lib/containers/oralPlan';
import { addSubject, suggestTitle, suggestTopics } from '../../api/containers';
import { topicCandidates, withTopics } from '../../components/containers/import/aiTopics';
import { track } from '../../lib/telemetry';
import { useDocumentTitle } from '../../lib/useDocumentTitle';
import { clearDraftValue, readDraftValue, writeDraftValue } from '../../lib/urlState';
import { usePhone } from '../../lib/usePhone';
import { useFrame } from '../../components/exams/useFrame';
import PaperSelect from '../../components/ui/PaperSelect';
import type { BankParseResult, BankPicture, PlanItem, Tempo, TestItem, Uuid } from '../../types/container';
import { dayText, errorText, IMPORT, isExamDateError, KEYS_AI_WORDS, nb, REVIEW, SETTINGS } from '../../components/containers/copyImport';
import { MOVE_MAX_DAYS } from '../../components/containers/MoveExamDialog';
import { addDay } from '../../components/containers/model';
import { ALL_QUESTIONS_MIN } from '../../lib/containers/plan';
import FilePick, { AddFileLink, platformOf } from '../../components/containers/import/FilePick';
import ImportQueue from '../../components/containers/import/ImportQueue';
import KeySource from '../../components/containers/import/KeySource';
import { KeyFileButton, KeyFileSections } from '../../components/containers/import/KeyFile';
import ReadingList, { type ReadingRow } from '../../components/containers/import/ReadingList';
import SubjectDetail from '../../components/containers/import/SubjectDetail';
import SubjectRows from '../../components/containers/import/SubjectRows';
import UpdatePreview from '../../components/containers/import/UpdatePreview';
import { fetchOldExams, ownContainers, plainExams, targetOptions as targetOptionsOf, type OldExam } from '../../components/containers/import/targets';
import {
  activeSubjects,
  aiKeyQueue,
  deriveSubjects,
  draftPlanInput,
  isSingleOralList,
  ITEMS_CAP,
  newImportId,
  NO_EDITS,
  pictureIds,
  queueOf,
  spotCheck,
  SUBJECTS_CAP,
  totalsOf,
  type FileFormat,
  type FileSource,
  type ImportEdits,
  type DraftSubject,
  type ImportFile,
  type ItemFix,
  type KeySignal,
} from '../../components/containers/import/importModel';
import { minutesLines } from '../../components/containers/import/minutesLines';
import { readBankAi, readBankQueued, ReadError } from '../../components/containers/import/readFiles';
import { createReadQueue, Throttled } from '../../components/containers/import/readQueue';
import BankReview from '../../components/containers/import/BankReview';
import { AiKeysCheck, AiKeysOffer, AiKeysStatus, NO_KEYS_RUN, type KeysRun } from '../../components/containers/import/AiKeys';
import { keysAiCandidates, keysAiErrorLine, keysAiForJoins, keysAiPrice, runKeysAi } from '../../components/containers/import/keysAi';
import { reviewCounts } from '../../components/containers/import/reviewModel';
import { useTelegramFile } from '../../lib/telegram/fileTicket';
import {
  freshSaveState,
  saveImport,
  saveStarted,
  saveUpdate,
  type SaveProgress,
  type SaveState,
  type SaveTarget,
  type SubjectJoin,
} from '../../components/containers/import/saveImport';
import { bestSource, joinPlans, joinTargets, planUpdate, updateItemInputs, updateSources } from '../../components/containers/import/updateModel';
import '../../components/exams/exams.css';
import '../../components/containers/import/import.css';
import './ImportPage.css';
import DateField from '../../components/ui/DateField';

/**
 * /exams/import — one door for every file (spec decision 21; Concept 1 §3.2 with spec v2.2 and both critiques):
 * files → reading → preview → problems → save. Several files at once (one per subject or one for all), pasted text,
 * a PDF read as a list without variants. The preview goes by subject; «Проверить» opens the problem queue, which never
 * blocks saving — only a missing name does. A single oral list becomes today's oral exam and goes on to its lectures;
 * everything else becomes one exam with subjects (or joins one: ?from=c:<id>, «Куда добавить»).
 *
 * «Обновить из файла» (?from=c:<id>&subject=<id>, Concept 1 §3.4): a newer file of one subject. Only its new questions
 * with variants are added; the ones already there stay as they are, keys included — a key that differs in the file is
 * listed by number and changes only in «Ключи» (updateModel.ts).
 *
 * The mandatory first run of the guide waits here (decision 25): deferGuideOnce() runs when this file loads on this
 * address and again as the page first renders, before the guide can open over a student who came to load a file.
 *
 * A reload keeps the import in this tab until it is saved (owner, 21.10: a reload lost the pasted list; lib/urlState.ts
 * drafts): each pasted list with what was read from it, the form, the fixes and the problem queue; the view is in the
 * address's #…. A file itself cannot be kept: next to a pasted list it stays in the list as a file to choose again, and
 * with files only the page opens at its first step with the form as it was.
 */

const IMPORT_PATH = /^\/exams\/(?:import|new)\/?$/;
if (typeof window !== 'undefined' && IMPORT_PATH.test(window.location.pathname)) deferGuideOnce();

const CONTAINER_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** 30–90 minutes, then «Все вопросы» (no minutes cap). */
const MINUTE_OPTIONS = [30, 45, 60, 90, ALL_QUESTIONS_MIN] as const;
const TEMPO_OPTIONS: readonly Tempo[] = ['date', 'fast'];
const READ_AT_ONCE = 2;

interface Entry {
  id: string;
  name: string;
  file: File | null;
  text: string | null;
  source: FileSource;
  format: FileFormat;
  keyText: string;
  keyFile: File | null;
  keySection: number | null;
  importId: string;
  status: 'reading' | 'done' | 'failed';
  result: BankParseResult | null;
  pdf: boolean;
  error: string | null;
  errorCode: string | null;
  /** The server asked to wait (429): the file is read again by itself at this moment (ms); null — not waiting. */
  waitUntil?: number | null;
}

interface FormState {
  target: string;
  title: string;
  titleTouched: boolean;
  date: string;
  dateTouched: boolean;
  perSubject: boolean;
  minutes: number | null;
  tempo: Tempo;
}

const NEW_FORM: FormState = {
  target: 'new',
  title: '',
  titleTouched: false,
  date: '',
  dateTouched: false,
  perSubject: false,
  minutes: null,
  tempo: 'date',
};

/** One entry as a reload keeps it: a pasted list with what was read from it, or only a file's name. */
interface KeptEntry {
  id: string;
  name: string;
  /** The pasted list; null for a file. */
  text: string | null;
  format: FileFormat;
  keyText: string;
  importId: string;
  result: BankParseResult | null;
}

interface ImportDraft {
  entries: KeptEntry[];
  form: FormState;
  edits: ImportEdits;
  queue: { uids: string[]; index: number } | null;
  /** What a save that stopped half-way wrote already: pressed again after a reload, it goes on from there. */
  save: SaveState;
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function isKeptEntry(value: unknown): value is KeptEntry {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.text === null || typeof value.text === 'string') &&
    typeof value.format === 'string' &&
    typeof value.keyText === 'string' &&
    typeof value.importId === 'string' &&
    (value.result === null || isObject(value.result))
  );
}

function isImportDraft(value: unknown): value is ImportDraft {
  if (!isObject(value) || !Array.isArray(value.entries) || !value.entries.every(isKeptEntry) || !isObject(value.form)) return false;
  const { edits, queue } = value;
  return (
    isObject(edits) &&
    isObject(edits.items) &&
    isObject(edits.subjects) &&
    isObject(edits.files) &&
    (queue === null || (isObject(queue) && Array.isArray(queue.uids) && typeof queue.index === 'number')) &&
    isObject(value.save)
  );
}

/** A file of the import before a reload: chosen again, it takes this row's place. */
const FILE_AGAIN = 'choose_again';

/** The import a reload brings back: with a pasted list, every entry (a file as one to choose again); else none. */
function keptEntries(kept: ImportDraft | null): Entry[] {
  if (!kept || !kept.entries.some((entry) => entry.text !== null)) return [];
  const entries = kept.entries.map(
    (entry): Entry => ({
      id: entry.id,
      name: entry.name,
      file: null,
      text: entry.text,
      source: entry.text === null ? 'file' : 'paste',
      format: entry.format,
      keyText: entry.keyText,
      keyFile: null,
      keySection: null,
      importId: entry.importId,
      // A list caught before it was read is read again as the page opens.
      status: entry.text === null ? 'failed' : entry.result ? 'done' : 'reading',
      result: entry.text === null ? null : entry.result,
      pdf: false,
      error: entry.text === null ? IMPORT.fileAgain : null,
      errorCode: entry.text === null ? FILE_AGAIN : null,
    }),
  );
  // The next entry's id comes after the kept ones (the fixes are kept by id).
  entrySeq = Math.max(entrySeq, ...entries.map((entry) => Number(entry.id.slice(1)) || 0));
  return entries;
}

type View =
  | { kind: 'main' }
  | { kind: 'subject'; key: string }
  | { kind: 'check' }
  | { kind: 'key'; fileId: string; paste: boolean }
  | { kind: 'review'; fileId: string };

function viewOf(hash: string): View {
  const value = decodeURIComponent(hash.replace(/^#/, ''));
  if (value === 'check') return { kind: 'check' };
  if (value.startsWith('review=')) return { kind: 'review', fileId: value.slice(7) };
  if (value.startsWith('s=')) return { kind: 'subject', key: value.slice(2) };
  if (value.startsWith('key=')) {
    const [fileId, flag] = value.slice(4).split('&');
    return { kind: 'key', fileId, paste: flag === 'paste' };
  }
  return { kind: 'main' };
}

/** The pictures of every file read (ids are hashes: one picture in two files is one). */
function filePictures(files: readonly ImportFile[]): Record<string, BankPicture> {
  return Object.assign({}, ...files.map((file) => file.result.pictures ?? {}));
}

/**
 * What is wrong with the exam dates about to be saved, or null: a date past `maxDay` (two years ahead: a year typed
 * as 2206), or one the database would refuse otherwise (before 2000, not a date: 0206, 20206). Empty dates are fine.
 */
export function examDateProblem(dates: ReadonlyArray<string | null | undefined>, maxDay: string): string | null {
  for (const value of dates) {
    if (!value) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01') return IMPORT.dateWrong;
    if (value > maxDay || value > '2100-12-31') return IMPORT.dateTooFar;
  }
  return null;
}

function localDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Minsk';
  } catch {
    return 'Europe/Minsk';
  }
}

let entrySeq = 0;

export default function ImportPage() {
  // Synchronously, before the shell's guide can open (spec decision 25).
  useState(() => {
    deferGuideOnce();
    return null;
  });
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [search] = useSearchParams();
  const phone = usePhone();
  const frame = useFrame<HTMLDivElement>();
  const overview = useContainersOverview();
  const formId = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  const fromRaw = search.get('from') ?? '';
  const fromId = fromRaw.startsWith('c:') && CONTAINER_ID.test(fromRaw.slice(2)) ? fromRaw.slice(2) : null;
  const containers = useMemo(() => ownContainers(overview.data), [overview.data]);
  const fromContainer = fromId ? containers.find((container) => container.id === fromId) ?? null : null;
  const fromTitle = fromContainer?.title ?? null;
  // «Обновить из файла»: the subject and its saved questions, to compare the file with.
  const subjectRaw = search.get('subject') ?? '';
  const updateId = fromId && CONTAINER_ID.test(subjectRaw) ? subjectRaw : null;
  const updateData = useContainerData((updateId && fromId ? fromId : '') as Uuid);
  const updateSummary = updateId ? updateData.data?.summary ?? null : null;
  const updateSubject = updateSummary?.subjects.find((subject) => subject.id === updateId) ?? null;
  const savedItems = useMemo<TestItem[]>(
    () => (updateSubject && updateData.data ? [...updateData.data.items.values()].filter((item) => item.subject_id === updateSubject.id) : []),
    [updateSubject, updateData.data],
  );
  useDocumentTitle(updateId ? IMPORT.titleUpdate : fromId ? IMPORT.titleAdd : IMPORT.docTitle);

  // Kept in this tab per door: a new exam, «Добавить предмет» of an exam, «Обновить из файла» of a subject.
  const draftKey = `import:${updateId ? `${fromId}:${updateId}` : fromId ?? 'new'}`;
  const [kept] = useState(() => readDraftValue(draftKey, isImportDraft));
  const [entries, setEntries] = useState<Entry[]>(() => keptEntries(kept));
  const [edits, setEdits] = useState<ImportEdits>(() => (kept && entries.length > 0 ? kept.edits : NO_EDITS));
  const [form, setForm] = useState<FormState>(() => (kept ? { ...NEW_FORM, ...kept.form } : NEW_FORM));
  const [nameTried, setNameTried] = useState(false);
  const [spotOpen, setSpotOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [queue, setQueue] = useState<{ uids: string[]; index: number } | null>(() => (kept && entries.length > 0 ? kept.queue : null));
  // A save a reload stopped half-way goes on from there when pressed again, as after a failed one.
  const [keptSave] = useState<SaveState | null>(() => (kept && entries.length > 0 ? { ...freshSaveState(), ...kept.save } : null));
  const [saving, setSaving] = useState<{ status: 'idle' | 'saving' | 'failed' | 'done'; error: string | null; progress: SaveProgress | null }>(() =>
    keptSave && saveStarted(keptSave) ? { status: 'failed', error: IMPORT.saveRetry, progress: null } : { status: 'idle', error: null, progress: null },
  );
  const saveState = useRef<SaveState>(keptSave ?? freshSaveState());
  // Every oral exam of the student with its number of questions (targets.ts fetchOldExams).
  const [exams, setExams] = useState<OldExam[]>([]);
  // «Добавить предмет»: the oral exam being added as it is, and why it was not.
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const platform = useMemo(
    () => platformOf(typeof navigator === 'undefined' ? '' : navigator.userAgent, typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0),
    [],
  );

  useEffect(() => {
    track('container.import_opened', { from: updateId ? 'subject' : fromId ? 'container' : 'new' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ───────────────── reading files, at most two at once (the importer allows 30 a minute, readQueue.ts) ─────────────────
  // A file the server refuses for now (429) waits as long as it asks and is read again by itself, in its place.

  const reading = useRef<ReturnType<typeof createReadQueue> | null>(null);
  reading.current ??= createReadQueue({ concurrency: READ_AT_ONCE });

  const update = useCallback((id: string, patch: Partial<Entry>) => {
    setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  }, []);

  const forgetEdits = useCallback((fileId: string) => {
    const prefix = `${fileId}:`;
    setEdits((current) => ({
      ...current,
      items: Object.fromEntries(Object.entries(current.items).filter(([uid]) => !uid.startsWith(prefix))),
      subjects: Object.fromEntries(Object.entries(current.subjects).filter(([key]) => !key.startsWith(prefix))),
      files: Object.fromEntries(Object.entries(current.files).filter(([id]) => id !== fileId)),
    }));
  }, []);

  // How many times each file was read: «Подобрать ключи с ИИ» drops answers for a file read again meanwhile.
  const readSeq = useRef(new Map<string, number>());
  const read = useCallback(
    (entry: Entry) => {
      // Refused for about three minutes: the usual line and its retry; a spent hour or day says so in the server's words.
      const give = (refusal: Throttled) => {
        const failure = new ReadError('rate_limited', refusal.long && refusal.detail ? refusal.detail : undefined);
        track('container.import_failed', { code: failure.code });
        update(entry.id, { status: entry.result ? 'done' : 'failed', error: failure.message, errorCode: failure.code, waitUntil: null });
      };
      reading.current!.push({
        onWait: (until) => update(entry.id, { waitUntil: until }),
        onGiveUp: give,
        attempt: async () => {
          let read: Awaited<ReturnType<typeof readBankQueued>>;
          try {
            read = await readBankQueued({
              file: entry.file ?? undefined,
              text: entry.text ?? undefined,
              format: entry.format,
              keyText: entry.keyText,
              keyFile: entry.keyFile,
              keySection: entry.keySection,
            });
          } catch (error) {
            if (error instanceof Throttled) throw error; // the server asks to wait: the queue reads it again by itself
            const failure = error instanceof ReadError ? error : new ReadError('unknown');
            track('container.import_failed', { code: failure.code });
            // A file read again (a key list, another format) keeps what it had: the line says what went wrong.
            update(entry.id, { status: entry.result ? 'done' : 'failed', error: failure.message, errorCode: failure.code, waitUntil: null });
            return;
          }
          const { result, pdf } = read;
          // a file read again: the AI's answers asked for its old questions no longer apply (runAiKeys isFresh)
          readSeq.current.set(entry.id, (readSeq.current.get(entry.id) ?? 0) + 1);
          forgetEdits(entry.id);
          update(entry.id, { status: 'done', result, pdf, error: null, errorCode: null, waitUntil: null });
          track('container.import_parsed', {
            items: result.stats.items,
            subjects: result.subjects.length,
            with_key: result.stats.with_key,
            layout: result.layout,
            kinds: Object.keys(result.stats.kinds ?? {}).sort().join(','),
          });
        },
      });
    },
    [forgetEdits, update],
  );

  const addFiles = useCallback(
    (files: File[]) => {
      const fresh: Entry[] = files.map((file) => ({
        id: `f${(entrySeq += 1)}`,
        name: file.name || IMPORT.pasteName,
        file,
        text: null,
        source: 'file',
        format: 'auto',
        keyText: '',
        keyFile: null,
        keySection: null,
        importId: newImportId(),
        status: 'reading',
        result: null,
        pdf: false,
        error: null,
        errorCode: null,
      }));
      const names = new Set(files.map((file) => file.name));
      setEntries((list) => [...list.filter((entry) => !(entry.errorCode === FILE_AGAIN && names.has(entry.name))), ...fresh]);
      fresh.forEach(read);
    },
    [read],
  );
  // A file forwarded to the Telegram bot (?tg=<ticket>, bot spec §4.7 F1) comes in through the same door.
  const telegramFile = useTelegramFile(addFiles);

  const addText = useCallback(
    (text: string) => {
      const entry: Entry = {
        id: `f${(entrySeq += 1)}`,
        name: IMPORT.pasteName,
        file: null,
        text,
        source: 'paste',
        format: 'auto',
        keyText: '',
        keyFile: null,
        keySection: null,
        importId: newImportId(),
        status: 'reading',
        result: null,
        pdf: false,
        error: null,
        errorCode: null,
      };
      setEntries((list) => [...list, entry]);
      read(entry);
    },
    [read],
  );

  const reread = useCallback(
    (fileId: string, patch: { format?: FileFormat; keyText?: string; keyFile?: File | null; keySection?: number | null }) => {
      const entry = entries.find((item) => item.id === fileId);
      if (!entry) return;
      const next: Entry = { ...entry, ...patch, status: 'reading', error: null, errorCode: null };
      update(fileId, { ...patch, status: 'reading', error: null, errorCode: null });
      read(next);
    },
    [entries, read, update],
  );

  // One key file for several variants (owner, 2026-10-14: the key to «Вариант 1–3» is one table «№ | В1 | В2 | В3»): once
  // a test file has taken its section, the same key file goes to the other files of this import that have no key of their
  // own and whose variant it holds. Each takes its own section (the importer never takes another variant's); a file the
  // student already gave a key keeps it, and a file it was given to once is not given it again.
  const sharedKey = useRef(new Set<string>());
  useEffect(() => {
    const donor = entries.find((entry) => entry.keyFile && entry.status === 'done' && typeof entry.result?.key_file?.used === 'number');
    const keyFile = donor?.keyFile;
    if (!donor || !keyFile) return;
    const variants = new Set((donor.result?.key_file?.sections ?? []).map((section) => section.variant).filter((v): v is number => typeof v === 'number'));
    for (const entry of entries) {
      if (entry.id === donor.id || entry.keyFile || entry.keyText.trim() || entry.status !== 'done' || !entry.result) continue;
      const variant = entry.result.variant;
      if (typeof variant !== 'number' || !variants.has(variant) || entry.result.stats.with_key > 0 || sharedKey.current.has(entry.id)) continue;
      sharedKey.current.add(entry.id);
      reread(entry.id, { keyFile, keySection: null });
    }
  }, [entries, reread]);

  // A pasted list a reload caught before it was read: read now, once.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    entries.filter((entry) => entry.status === 'reading').forEach(read);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // What a reload keeps, until the import is saved.
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    const pasted = entries.some((entry) => entry.text !== null);
    if (!pasted && JSON.stringify(form) === JSON.stringify(NEW_FORM)) {
      clearDraftValue(draftKey);
      return;
    }
    writeDraftValue(draftKey, {
      entries: entries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        text: entry.text,
        format: entry.format,
        keyText: entry.keyText,
        importId: entry.importId,
        // What is being read again is read again after a reload.
        result: entry.text !== null && entry.status === 'done' ? entry.result : null,
      })),
      form,
      edits,
      queue,
      save: saveState.current,
    } satisfies ImportDraft);
    // `saving` too: a save writes as it goes (saveState), and a reload must not save it all again.
  }, [draftKey, entries, form, edits, queue, saving]);
  const forgetDraft = () => {
    sent.current = true;
    clearDraftValue(draftKey);
    clearDraftValue(`${draftKey}:paste`);
  };

  // ───────────────────────────── what the files make ─────────────────────────────

  const files: ImportFile[] = useMemo(
    () =>
      entries
        .filter((entry) => entry.result)
        .map((entry) => ({
          id: entry.id,
          name: entry.name,
          importId: entry.importId,
          source: entry.pdf ? 'pdf' : entry.source,
          format: entry.format,
          keyText: entry.keyText,
          keyFileName: entry.keyFile ? entry.keyFile.name : null,
          result: entry.result!,
        })),
    [entries],
  );
  const subjects = useMemo(() => deriveSubjects(files, edits), [files, edits]);
  const active = useMemo(() => activeSubjects(subjects), [subjects]);
  const totals = useMemo(() => totalsOf(subjects), [subjects]);
  const problems = useMemo(() => queueOf(subjects), [subjects]);
  // «Подобрать ключи с ИИ» (owner, 2026-11-04): the AI keys waiting for the student; what it would send is below (aiCandidates)
  const aiChecks = useMemo(() => aiKeyQueue(subjects), [subjects]);
  const [keysRun, setKeysRun] = useState<KeysRun>(NO_KEYS_RUN);
  const aiRunning = keysRun.status === 'running';
  const editsRef = useRef(edits);
  editsRef.current = edits;
  const [sourceKey, setSourceKey] = useState<string | null>(null);
  const sources = useMemo(() => (updateId ? updateSources(subjects) : []), [updateId, subjects]);
  const source = useMemo(
    () =>
      sources.find((entry) => entry.key === sourceKey) ??
      (updateSubject ? bestSource(sources, savedItems, updateSubject.title) : null),
    [sources, sourceKey, updateSubject, savedItems],
  );
  const updatePlan = useMemo(
    () => (updateSubject && updateData.data ? planUpdate(source, savedItems, updateSubject) : null),
    [updateSubject, updateData.data, source, savedItems],
  );
  // The queue of an update: only the questions it adds.
  const shownProblems = useMemo(() => {
    if (!updateId) return problems;
    const uids = new Set(updatePlan ? [...updatePlan.add, ...updatePlan.blocked].map((item) => item.uid) : []);
    return problems.filter((entry) => uids.has(entry.uid));
  }, [updateId, updatePlan, problems]);
  const singleOral = isSingleOralList(subjects);
  const removedCount = subjects.length - active.length;

  // A file waiting for the server (429) counts down its seconds; the clock ticks only while one waits.
  const [clock, setClock] = useState(() => Date.now());
  const waitingUntil = entries.reduce(
    (latest, entry) => Math.max(latest, entry.status === 'reading' ? entry.waitUntil ?? 0 : 0),
    keysRun.status === 'running' ? keysRun.waitUntil ?? 0 : 0,
  );
  useEffect(() => {
    if (waitingUntil <= Date.now()) return undefined;
    setClock(Date.now());
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [waitingUntil]);

  const firstRead = entries.some((entry) => entry.status === 'reading' && !entry.result);
  const stage: 'pick' | 'reading' | 'preview' = entries.length === 0 ? 'pick' : firstRead || files.length === 0 ? 'reading' : 'preview';
  const rereading = entries.some((entry) => entry.status === 'reading' && entry.result);

  // ───────────────────────────── where it goes, its name, date and minutes ─────────────────────────────

  // The oral exams: «Куда добавить» of a new exam (its preview), the offer of «Добавить предмет» (its first step).
  const wantsExams = Boolean(user?.id) && !updateId && (fromId ? stage === 'pick' : stage === 'preview');
  useEffect(() => {
    if (!user?.id || !wantsExams) return;
    let live = true;
    fetchOldExams(user.id).then((list) => {
      if (live) setExams(list);
    });
    return () => {
      live = false;
    };
  }, [user?.id, wantsExams]);
  const attached = overview.data?.attached_exam_ids;
  const oldExams = useMemo(() => plainExams(exams, attached ?? []), [exams, attached]);

  const today = localDay();
  // Two of one name are told apart by their date and size, as the exam lists show them (usability check 2026-10-10, m4).
  const targetOptions = useMemo(() => targetOptionsOf(containers, exams, attached ?? [], today), [containers, exams, attached, today]);
  // A target that left the list (the exam was deleted elsewhere) shows and saves as a new exam, never silently.
  const targetValue = fromId ? `c:${fromId}` : targetOptions.some((option) => option.value === form.target) ? form.target : 'new';
  const targetKind: SaveTarget['kind'] = targetValue === 'new' ? 'new' : targetValue.startsWith('c:') ? 'container' : 'old';
  const oldExam = targetKind === 'old' ? oldExams.find((exam) => `old:${exam.id}` === targetValue) ?? null : null;
  const container = targetKind === 'container' ? containers.find((item) => `c:${item.id}` === targetValue) ?? null : null;

  // Adding to an exam that has a subject of the same name as a subject of variants: its new variants land in that
  // subject (owner, 2026-11-04), its new questions only, compared with the ones saved (updateModel.ts joinPlans).
  const joinIds = useMemo(
    () => (!updateId && targetKind === 'container' && container ? joinTargets(subjects, container.subjectList) : {}),
    [updateId, targetKind, container, subjects],
  );
  const joinNeeded = Object.keys(joinIds).length > 0;
  const joinData = useContainerData((joinNeeded && container ? container.id : '') as Uuid);
  const joins = useMemo(
    () =>
      joinNeeded && joinData.data
        ? joinPlans(subjects, joinIds, { subjects: joinData.data.summary.subjects, items: [...joinData.data.items.values()] })
        : {},
    [joinNeeded, joinData.data, subjects, joinIds],
  );
  const joined = active.filter((subject) => joins[subject.key]);
  // The queue of a joining subject: only the questions it adds (the ones already in the exam stay as they are).
  const previewProblems = useMemo(() => {
    const keys = Object.keys(joins);
    if (keys.length === 0) return problems;
    const adding = new Set(keys.flatMap((key) => [...joins[key].plan.add, ...joins[key].plan.blocked].map((item) => item.uid)));
    return problems.filter((entry) => !(entry.subjectKey in joins) || adding.has(entry.uid));
  }, [problems, joins]);
  // What «Подобрать ключи с ИИ» would send: of a subject joining the exam's own, only the questions it adds (the ones
  // already in the exam are not saved again, so the AI is not asked about them).
  const aiCandidates = useMemo(() => (updateId ? [] : keysAiForJoins(keysAiCandidates(subjects, edits), joins)), [updateId, subjects, edits, joins]);
  const joinedTest = joined.reduce((sum, subject) => sum + subject.test.length, 0);
  const joinedAdd = joined.reduce((sum, subject) => sum + joins[subject.key].plan.add.length, 0);

  // An oral exam joining as subject 1 names the new exam (with the file's one subject: both names).
  const suggestion =
    targetKind === 'old'
      ? oldExam
        ? active.length === 1
          ? IMPORT.nameTwo(oldExam.title, active[0].title)
          : oldExam.title
        : ''
      : active.length === 1
        ? active[0].title
        : active.length === 2
          ? IMPORT.nameTwo(active[0].title, active[1].title)
          : '';
  const title = form.titleTouched ? form.title : suggestion;
  // «Назвать по вопросам»: the model reads the first questions and names the subject; the name goes into the field,
  // where it can be changed (the file's name is often not a name: «01 Таблица, ответ жирным — 12 вопросов»)
  const nameQuestions = useMemo(
    () => active.flatMap((subject) => [...subject.test.map((item) => item.text), ...subject.oral.map((item) => item.text)]).filter((text) => text.trim().length >= 3).slice(0, 20),
    [active],
  );
  const [nameAi, setNameAi] = useState<{ status: 'idle' | 'wait' | 'none' } | { status: 'failed'; text: string }>({ status: 'idle' });
  const suggestName = () => {
    setNameAi({ status: 'wait' });
    suggestTitle({ fileName: active[0]?.fileName ?? '', questions: nameQuestions }).then(
      (name) => {
        if (!name) {
          setNameAi({ status: 'none' });
          return;
        }
        setForm((current) => ({ ...current, title: name, titleTouched: true }));
        setNameAi({ status: 'idle' });
      },
      (error: unknown) => setNameAi({ status: 'failed', text: errorText(error) }),
    );
  };
  const date = form.dateTouched ? form.date : targetKind === 'old' ? oldExam?.exam_date ?? '' : form.date;
  const perSubject = form.perSubject && active.length > 1 && targetKind !== 'container';
  const subjectDates = active.map((subject) => subject.date);
  const anyDate = perSubject ? subjectDates.some(Boolean) : Boolean(date);
  const showName = targetKind !== 'container';
  // «Разложить по темам»: one subject whose file has no headings — the model marks where each topic starts, and the
  // file's result gets the topics as if it had them (import/aiTopics.ts); the questions keep their order
  const topicItems = useMemo(() => (active.length === 1 && !updateId ? topicCandidates(active[0]) : null), [active, updateId]);
  const [topicsAi, setTopicsAi] = useState<{ status: 'idle' | 'wait' | 'none' } | { status: 'done'; titles: string[] } | { status: 'failed'; text: string }>({ status: 'idle' });
  const sortTopics = () => {
    const subject = active[0];
    if (!topicItems || !subject) return;
    setTopicsAi({ status: 'wait' });
    suggestTopics(topicItems.map((entry) => entry.text)).then(
      (parts) => {
        if (parts.length === 0) {
          setTopicsAi({ status: 'none' });
          return;
        }
        const positions = topicItems.map((entry) => entry.position);
        setEntries((list) => list.map((entry) => (entry.id === subject.fileId && entry.result ? { ...entry, result: withTopics(entry.result, positions, parts) } : entry)));
        setTopicsAi({ status: 'done', titles: parts.map((part) => part.title) });
      },
      (error: unknown) => setTopicsAi({ status: 'failed', text: errorText(error) }),
    );
  };
  // One oral list into a new exam is today's oral exam (decision 21): no minutes a day, no plan.
  const asOralExam = targetKind === 'new' && singleOral;
  const showMinutes = targetKind !== 'container' && !asOralExam;
  const showDate = targetKind !== 'container';
  // The latest exam date, as «Настройки» and «Перенести экзамен» take it (two years ahead); the database keeps
  // 2000–2100 only. A date out of that is said before saving: an oral exam saved first must not stay behind.
  const maxDay = addDay(today, MOVE_MAX_DAYS);
  const datesSent = !showDate ? [] : perSubject ? subjectDates : targetKind === 'old' && !form.dateTouched ? [] : [date];
  const dateProblem = examDateProblem(datesSent, maxDay);

  // The oral exam joining as subject 1, as the exam's page will plan it: its questions in the plan, from its sheet
  // (lib/containers/oralPlan.ts, read once it is chosen). Undefined while read, null when it could not be.
  const [oldPlan, setOldPlan] = useState<{ examId: string; items: PlanItem[] | null } | null>(null);
  const oldId = oldExam?.id ?? null;
  useEffect(() => {
    if (!oldId) return undefined;
    let live = true;
    loadOralPlanItems([{ examId: oldId, subjectId: `old:${oldId}` }], Date.now(), timeZone()).then(
      (parts) => {
        if (live) setOldPlan({ examId: oldId, items: parts[0]?.items ?? [] });
      },
      () => {
        if (live) setOldPlan({ examId: oldId, items: null });
      },
    );
    return () => {
      live = false;
    };
  }, [oldId]);
  const oldItems = oldId && oldPlan?.examId === oldId ? oldPlan.items : undefined;

  // The questions about to be saved, nothing answered yet: what the minutes reach by the date (the plan's own line),
  // with the joining oral exam's. The exam's size after saving tells the line whether it counts all of it («в плане»
  // when not: questions without a key, oral ones waiting for lectures — usability check 2026-10-10, m6).
  const examSize = active.reduce((sum, subject) => sum + subject.test.length + subject.oral.length, 0) + (oldExam?.questions ?? 0);
  const draftInput = useMemo(() => {
    // «Как можно быстрее» needs no date; «Равномерно до даты» without one has no line (minutesLines says nothing).
    if (!showMinutes || (totals.test === 0 && !oldItems?.length)) return null;
    try {
      const extra =
        oldExam && oldItems && oldItems.length > 0
          ? { id: `old:${oldExam.id}`, title: oldExam.title, date: oldExam.exam_date ?? (perSubject ? null : date || null), items: oldItems }
          : null;
      return draftPlanInput(subjects, { now: Date.now(), tz: timeZone(), today, minutes: 60, date: date || null, perSubject, extra, examQuestions: examSize });
    } catch {
      return null;
    }
  }, [showMinutes, totals.test, subjects, today, date, perSubject, oldExam, oldItems, examSize]);
  const base = useMemo(() => minutesLines(draftInput, 60), [draftInput]);
  // Without a date 60 minutes; with one, the smallest option that is enough (90 when none is).
  const defaultMinutes = !base ? 60 : base.option ?? 90;
  const minutes = form.minutes ?? defaultMinutes;
  // The line waits for the joining oral exam's questions: without them it would count too few.
  const lines = useMemo(
    () => (targetKind === 'old' && !Array.isArray(oldItems) ? null : minutesLines(draftInput, minutes, form.tempo)),
    [targetKind, oldItems, draftInput, minutes, form.tempo],
  );

  // ───────────────────────────── views (the address's #… so «назад» closes them) ─────────────────────────────

  const view = viewOf(location.hash);
  const openView = (hash: string) => navigate({ search: location.search, hash }, { state: { importView: true } });
  const closeView = () => {
    if ((location.state as { importView?: boolean } | null)?.importView) navigate(-1);
    else navigate({ search: location.search, hash: '' }, { replace: true });
  };
  /**
   * «Подобрать ключи с ИИ» for every subject (scope null) or one: only on the press; one request per subject (split as
   * the server takes them), one after another, waiting when the server asks to; after each, the keys and the notes go
   * into the import's fixes, so the page and the queue use them at once and they outlive a re-render. While it runs the
   * files are not read again and the import is not saved (aiRunning); an answer for a question that changed anyway (its
   * file read again by a shared key file, a key set by hand in the queue) is dropped.
   */
  const runAiKeys = async (scope: string | null) => {
    if (keysRun.status === 'running') return;
    const candidates = aiCandidates.filter((candidate) => scope === null || candidate.subjectKey === scope);
    if (candidates.length === 0) return;
    const sentSeq = new Map(candidates.map((candidate) => [candidate.fileId, readSeq.current.get(candidate.fileId) ?? 0]));
    const fresh = (uid: string, fileId: string, items: ImportEdits['items']) =>
      (readSeq.current.get(fileId) ?? 0) === sentSeq.get(fileId) && !items[uid]?.correct;
    setKeysRun({ status: 'running', scope, done: 0, total: candidates.length, outcome: null, error: null, waitUntil: null });
    const fileOf = new Map(candidates.map((candidate) => [candidate.uid, candidate.fileId]));
    const outcome = await runKeysAi(
      candidates,
      (fixes, progress) => {
        setEdits((current) => {
          const kept = Object.entries(fixes).filter(([uid]) => fresh(uid, fileOf.get(uid) ?? '', current.items));
          return { ...current, items: { ...current.items, ...Object.fromEntries(kept.map(([uid, fix]) => [uid, { ...current.items[uid], ...fix }])) } };
        });
        setKeysRun((current) => ({ ...current, done: progress.done }));
      },
      undefined,
      {
        isFresh: (candidate) => fresh(candidate.uid, candidate.fileId, editsRef.current.items),
        onWait: (until) => setKeysRun((current) => ({ ...current, waitUntil: until })),
      },
    );
    track('container.import_keys_ai', { sent: outcome.sent, keyed: outcome.keyed, units: outcome.units, failed: outcome.error ? 1 : 0 });
    setKeysRun({ status: outcome.error ? 'failed' : 'done', scope, done: outcome.sent, total: candidates.length, outcome, error: outcome.error ? keysAiErrorLine(outcome.error) : null, waitUntil: null });
  };

  const openQueue = (uids: string[]) => {
    setQueue({ uids, index: 0 });
    openView('#check');
  };

  const setItemFix = useCallback((uid: string, fix: ItemFix) => {
    setEdits((current) => ({ ...current, items: { ...current.items, [uid]: { ...current.items[uid], ...fix } } }));
  }, []);
  const setSubjectEdit = (key: string, patch: Record<string, unknown>) =>
    setEdits((current) => ({ ...current, subjects: { ...current.subjects, [key]: { ...current.subjects[key], ...patch } } }));
  const setFileEdit = (fileId: string, patch: Record<string, unknown>) =>
    setEdits((current) => ({ ...current, files: { ...current.files, [fileId]: { ...current.files[fileId], ...patch } } }));
  // A subject made of variants (owner, 2026-11-04): what the student does to «the file» goes to each of its files.
  const variantSubjectOf = (fileId: string): DraftSubject | null =>
    subjects.find((subject) => subject.files.length > 1 && subject.files.some((entry) => entry.id === fileId)) ?? null;
  const filesOf = (fileId: string): string[] => variantSubjectOf(fileId)?.files.map((entry) => entry.id) ?? [fileId];
  const setSplit = (key: string, split: boolean) => setEdits((current) => ({ ...current, split: { ...current.split, [key]: split } }));

  // ───────────────────────────── saving ─────────────────────────────

  const started = saveStarted(saveState.current);
  const locked = saving.status === 'saving' || started;
  const subjectsAfter = active.length - joined.length + (targetKind === 'old' ? 1 : 0) + (container ? container.subjects : 0);
  const itemsAfter = totals.test - joinedTest + joinedAdd + (container ? container.items : 0);
  // While the AI answers, saving waits (the keys it brings would miss the save) and says why.
  const missing = !user
    ? IMPORT.signedOut
    : aiRunning
      ? KEYS_AI_WORDS.wait
      : dateProblem
        ? dateProblem
        : active.length === 0
          ? IMPORT.nothingLeft
          : showName && !title.trim()
            ? IMPORT.nameMissing
            : !asOralExam && subjectsAfter > SUBJECTS_CAP
              ? IMPORT.tooManySubjects(subjectsAfter)
              : itemsAfter > ITEMS_CAP
                ? IMPORT.tooManyItems(itemsAfter)
                : joinNeeded && !joinData.data
                  ? joinData.error
                    ? IMPORT.joinLoadFailed
                    : IMPORT.joinLoading
                  : null;
  // Reading a file again while the AI answers would change the questions it was asked about: those buttons wait too.
  const rereadLocked = locked || aiRunning;

  useEffect(() => {
    if (stage === 'pick' || saving.status === 'done') return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [stage, saving.status]);

  const updateCount = updateSummary && updatePlan ? updateSummary.items_version.count + updatePlan.add.length : 0;
  const updateMissing = !updateId
    ? null
    : !user
      ? IMPORT.signedOut
      : !updateData.data
        ? updateData.error
          ? IMPORT.updateLoadFailed
          : IMPORT.updateLoading
        : !updateSubject
          ? IMPORT.updateNotFound
          : updateSummary?.role !== 'owner'
            ? IMPORT.updateAuthorOnly
            : updateCount > ITEMS_CAP
              ? IMPORT.tooManyItems(updateCount)
              : null;
  const subjectHref = `/exams/c/${fromId ?? ''}/s/${updateId ?? ''}`;
  const firstDiffer = updatePlan?.keyDiffers[0] ?? null;
  const keysHref = `/exams/c/${fromId ?? ''}/keys?s=${updateId ?? ''}${firstDiffer?.saved.file_no ? `&no=${encodeURIComponent(firstDiffer.saved.file_no)}` : ''}`;

  const runUpdate = async () => {
    if (saving.status === 'saving' || updateMissing || !updatePlan || !updateId) return;
    if (updatePlan.add.length === 0) {
      // Nothing new: a differing key is the next thing to look at, in «Ключи».
      forgetDraft();
      navigate(firstDiffer ? keysHref : subjectHref, { replace: true });
      return;
    }
    // Each question's ref carries its own file's import id (a subject of variants has several files).
    const importIds = new Map(files.map((file) => [file.id, file.importId]));
    const importId = (fileId: string) => importIds.get(fileId) ?? 'imp';
    setSaving({ status: 'saving', error: null, progress: null });
    try {
      await saveUpdate(
        {
          subjectId: updateId,
          topics: updatePlan.topics,
          items: (place) => updateItemInputs(updatePlan, importId, place),
          pictures: fromId ? { containerId: fromId, ids: pictureIds({ test: updatePlan.add }), data: filePictures(files) } : undefined,
        },
        saveState.current,
        (progress) => setSaving((current) => ({ ...current, progress })),
      );
      track('container.updated', {
        added: updatePlan.add.length,
        same: updatePlan.same,
        key_differs: updatePlan.keyDiffers.length,
        not_in_file: updatePlan.notInFile,
        topics_added: updatePlan.topics ? updatePlan.topics.length - (updateSubject?.topic_titles.length ?? 0) : 0,
      });
      setSaving({ status: 'done', error: null, progress: null });
      forgetDraft();
      navigate(subjectHref, { replace: true });
    } catch (error) {
      setSaving({ status: 'failed', error: saveStarted(saveState.current) ? IMPORT.saveRetry : errorText(error, {}, IMPORT.saveFailed), progress: null });
    }
  };

  /** The joining subjects as saveImport takes them: their new questions, refs by each question's own file. */
  const joinInputs = (importIdsOf: Map<string, string>): Record<string, SubjectJoin> =>
    Object.fromEntries(
      joined.map((subject) => {
        const { subjectId, plan } = joins[subject.key];
        const join: SubjectJoin = {
          subjectId,
          topics: plan.topics,
          items: (place) => updateItemInputs(plan, (fileId) => importIdsOf.get(fileId) ?? 'imp', place),
          pictureIds: pictureIds({ test: plan.add }),
          count: plan.add.length,
        };
        return [subject.key, join];
      }),
    );

  const runSave = async () => {
    if (updateId) {
      await runUpdate();
      return;
    }
    if (saving.status === 'saving') return;
    if (missing) {
      if (missing === IMPORT.nameMissing) {
        setNameTried(true);
        nameRef.current?.focus();
        nameRef.current?.scrollIntoView?.({ block: 'center' });
      }
      return;
    }
    const importIdsOf = new Map(files.map((file) => [file.id, file.importId]));
    const target: SaveTarget =
      targetKind === 'container'
        ? { kind: 'container', containerId: targetValue.slice(2), title: container?.title ?? fromTitle ?? '' }
        : targetKind === 'old' && oldExam
          ? { kind: 'old', examId: oldExam.id, title: oldExam.title }
          : { kind: 'new' };
    setSaving({ status: 'saving', error: null, progress: null });
    try {
      const path = await saveImport(
        {
          userId: user!.id,
          target,
          title,
          date: date || null,
          perSubject,
          minutes: showMinutes ? minutes : null,
          tempo: form.tempo,
          subjects: active,
          importIds: Object.fromEntries(files.map((file) => [file.id, file.importId])),
          pictures: filePictures(files),
          joins: target.kind === 'container' ? joinInputs(importIdsOf) : undefined,
        },
        saveState.current,
        (progress) => setSaving((current) => ({ ...current, progress })),
      );
      track('container.saved', {
        items: totals.test,
        subjects: active.length,
        oral_subjects: active.filter((subject) => subject.oral.length > 0).length,
        target: target.kind,
        single_oral: singleOral,
      });
      setSaving({ status: 'done', error: null, progress: null });
      forgetDraft();
      navigate(path, { replace: true });
    } catch (error) {
      const partial = saveStarted(saveState.current);
      // the database's date guard: pressing again would not help, the date must change
      const line = isExamDateError(error) ? IMPORT.dateTooFar : partial ? IMPORT.saveRetry : errorText(error, {}, IMPORT.saveFailed);
      setSaving({ status: 'failed', error: line, progress: null });
    }
  };

  // ───────────────────────────── render ─────────────────────────────

  const heading = updateId ? IMPORT.titleUpdate : fromId ? IMPORT.titleAdd : IMPORT.title;
  const crumb = updateId ? (
    <Link to={subjectHref}>{updateSubject?.title ?? fromTitle ?? IMPORT.titleUpdate}</Link>
  ) : fromId ? (
    <Link to={`/exams/c/${fromId}`}>{fromTitle ?? IMPORT.titleAdd}</Link>
  ) : (
    <Link to="/exams">{IMPORT.crumb}</Link>
  );
  const header = (
    <header className="ex-head im-head">
      <div style={{ minWidth: 0 }}>
        <p className="ex-crumb">{crumb}</p>
        <h1 className="ex-h1">{heading}</h1>
      </div>
    </header>
  );

  const readingRows: ReadingRow[] = entries.map((entry) => ({
    id: entry.id,
    name: entry.name,
    status: entry.status,
    found: entry.result?.stats.items ?? null,
    error: entry.status === 'failed' ? entry.error : null,
    retry: entry.status === 'failed' && (entry.errorCode === 'network' || entry.errorCode === 'unknown' || entry.errorCode === 'rate_limited'),
    wait: entry.status === 'reading' && entry.waitUntil && entry.waitUntil > clock ? Math.ceil((entry.waitUntil - clock) / 1000) : null,
  }));
  const removeEntry = (id: string) => {
    setEntries((list) => list.filter((entry) => entry.id !== id));
    forgetEdits(id);
  };
  const retryEntry = (id: string) => {
    const entry = entries.find((item) => item.id === id);
    if (!entry) return;
    update(id, { status: 'reading', error: null, errorCode: null });
    read({ ...entry, status: 'reading' });
  };

  // «Обновить из файла» that cannot go on (no such subject, not the author): say so instead of asking for a file.
  const updateRefused = Boolean(updateId && updateData.data && (!updateSubject || updateSummary?.role !== 'owner'));
  const updateFailed = Boolean(updateId && updateData.error && !updateData.data);
  // While the subject loads, the bar says so; the body speaks only when something is wrong.
  const updateNote = updateRefused || updateFailed ? (
    <section className="im-found-sec">
      <p className="im-line" role={updateFailed ? 'alert' : 'status'}>
        {updateMissing}
      </p>
      {updateFailed ? (
        <p className="im-line">
          <button type="button" className="sf-link" onClick={updateData.reload}>
            {IMPORT.retryFile}
          </button>
        </p>
      ) : updateRefused ? (
        <p className="im-line">
          <Link className="sf-link" to={updateSubject ? subjectHref : `/exams/c/${fromId ?? ''}`}>
            {IMPORT.updateToExam}
          </Link>
        </p>
      ) : null}
    </section>
  ) : null;

  // «Добавить предмет» of an exam: an oral exam the student already has joins it as it is, no file needed
  // (container_subject_add takes its exam_id, as container_create does for «Куда добавить»; usability check 2026-10-10, m4).
  const addOral = async (exam: OldExam) => {
    if (!fromId || adding !== null) return;
    setAdding(exam.id);
    setAddError(null);
    try {
      await addSubject(fromId, { title: exam.title.slice(0, 200), exam_id: exam.id });
      track('container.oral_added', { questions: exam.questions });
      navigate(`/exams/c/${fromId}`, { replace: true });
    } catch (error) {
      setAddError(errorText(error, {}, IMPORT.saveFailed));
      setAdding(null);
    }
  };
  const oralOffer =
    fromContainer && !updateId && oldExams.length > 0 ? (
      <section className="im-offer" aria-labelledby={`${formId}-offer`}>
        <h2 className="im-offer-h" id={`${formId}-offer`}>
          {IMPORT.oralOffer}
        </h2>
        <ul className="im-rows">
          {oldExams.map((exam) => (
            <li key={exam.id}>
              <button type="button" className="im-row" disabled={adding !== null} aria-busy={adding === exam.id || undefined} onClick={() => void addOral(exam)}>
                <span className="im-row-title">{exam.title}</span>
                <span className="im-row-meta">{nb(IMPORT.oralOfferMeta(exam.exam_date ? dayText(exam.exam_date) : '', exam.questions))}</span>
                <svg className="im-row-go" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
        {addError ? (
          <p className="im-line" role="alert">
            {addError}
          </p>
        ) : null}
      </section>
    ) : null;

  if (stage === 'pick') {
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        {header}
        {telegramFile.line ? <p className="im-line" role={telegramFile.alert ? 'alert' : 'status'}>{nb(telegramFile.line)}</p> : null}
        {updateRefused ? (
          updateNote
        ) : (
          <FilePick
            phone={phone}
            side={frame.side && !updateId}
            platform={platform}
            onFiles={addFiles}
            onText={addText}
            title={updateId ? IMPORT.updateDropTitle : undefined}
            lede={updateId && updateSubject ? IMPORT.updateLede(updateSubject.title) : undefined}
            draftKey={`${draftKey}:paste`}
          />
        )}
        {oralOffer}
        {fromContainer || updateId ? null : (
          <p className="im-line im-tickets" data-muted="">
            {IMPORT.ticketsAsk}{' '}
            <Link className="sf-link" to={TICKETS_EDITOR_PATH}>
              {IMPORT.ticketsGo}
            </Link>
          </p>
        )}
      </div>
    );
  }

  if (stage === 'reading') {
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        {header}
        <ReadingList rows={readingRows} onRemove={removeEntry} onRetry={retryEntry} onFiles={addFiles} heading />
        {platform !== 'other' ? <p className="im-tg">{platform === 'android' ? IMPORT.tgAndroid : IMPORT.tgIphone}</p> : null}
      </div>
    );
  }

  // The preview and its views.
  const detailSubject = view.kind === 'subject' ? subjects.find((subject) => subject.key === view.key) ?? null : null;
  const keyFile = view.kind === 'key' ? files.find((file) => file.id === view.fileId) ?? null : null;
  const keyEntry = view.kind === 'key' ? entries.find((entry) => entry.id === view.fileId) ?? null : null;

  if (view.kind === 'check' && queue) {
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        <ImportQueue
          subjects={subjects}
          uids={queue.uids}
          index={queue.index}
          onIndex={(index) => setQueue((current) => (current ? { ...current, index } : current))}
          onFix={setItemFix}
          onDone={closeView}
          pictures={filePictures(files)}
        />
      </div>
    );
  }

  const reviewEntry = view.kind === 'review' ? entries.find((entry) => entry.id === view.fileId && entry.result) ?? null : null;
  if (view.kind === 'review' && reviewEntry?.result) {
    const entry = reviewEntry;
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        <BankReview
          key={entry.id}
          result={entry.result as BankParseResult}
          fileName={entry.name}
          runAi={
            entry.pdf
              ? undefined
              : async () => {
                  const result = await readBankAi({
                    file: entry.file ?? undefined,
                    text: entry.text ?? undefined,
                    format: entry.format,
                    keyText: entry.keyText,
                    keyFile: entry.keyFile,
                    keySection: entry.keySection,
                  });
                  track('container.import_ai', { units: result.ai?.units ?? 0, found: result.ai?.found ?? 0, rejected: result.ai?.rejected_keys ?? 0 });
                  return result;
                }
          }
          onDone={(result) => {
            forgetEdits(entry.id);
            update(entry.id, { result });
            closeView();
          }}
          onBack={closeView}
        />
      </div>
    );
  }

  if (view.kind === 'key' && keyFile && keyEntry) {
    // Variants of one subject: the mark and the key file go to every variant, the key list to the one chosen.
    const keyGroup = variantSubjectOf(keyFile.id);
    const keyIds = filesOf(keyFile.id);
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        <KeySource
          file={keyFile}
          signal={edits.files[keyFile.id]?.signal ?? 'auto'}
          busy={keyEntry.status === 'reading' || aiRunning}
          focusKeyText={view.paste}
          onSignal={(signal: KeySignal) => keyIds.forEach((id) => setFileEdit(id, { signal }))}
          onKeyText={(text) => reread(keyFile.id, { keyText: text })}
          onKeyFile={(chosen) => keyIds.forEach((id) => reread(id, { keyFile: chosen, keySection: null }))}
          onKeySection={(index) => reread(keyFile.id, { keySection: index })}
          onClose={closeView}
          variants={keyGroup?.files.map((entry) => ({ id: entry.id, label: entry.variant !== null ? `Вариант ${entry.variant}` : entry.name }))}
          onVariant={(id) =>
            navigate({ search: location.search, hash: `#key=${encodeURIComponent(id)}${view.paste ? '&paste' : ''}` }, { replace: true, state: location.state })
          }
        />
        {keyEntry.error ? (
          <p className="ex-note" role="alert">
            {keyEntry.error}
          </p>
        ) : null}
      </div>
    );
  }

  if (view.kind === 'subject' && detailSubject) {
    const detailIds = detailSubject.files.map((file) => file.id);
    const detailEntries = entries.filter((item) => detailIds.includes(item.id));
    const variants = detailSubject.variants;
    return (
      <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
        <SubjectDetail
          subject={detailSubject}
          phone={phone}
          onBack={closeView}
          onRename={(name) => setSubjectEdit(detailSubject.key, { title: name })}
          onRemove={() => {
            setSubjectEdit(detailSubject.key, { removed: true });
            closeView();
          }}
          onRestore={() => setSubjectEdit(detailSubject.key, { removed: false })}
          onCheck={() => {
            const uids = previewProblems.filter((entryItem) => entryItem.subjectKey === detailSubject.key).map((entryItem) => entryItem.uid);
            openQueue(uids);
          }}
          aiKeys={(() => {
            const mine = aiCandidates.filter((candidate) => candidate.subjectKey === detailSubject.key);
            const checks = aiChecks.filter((entryItem) => entryItem.subjectKey === detailSubject.key);
            return (
              <>
                <AiKeysOffer
                  count={mine.length}
                  cost={keysAiPrice(mine)}
                  busy={locked || keysRun.status === 'running'}
                  onRun={() => void runAiKeys(detailSubject.key)}
                />
                {keysRun.scope === null || keysRun.scope === detailSubject.key ? <AiKeysStatus run={keysRun} now={clock} /> : null}
                <AiKeysCheck count={checks.length} busy={locked} label={IMPORT.problemsGo} onOpen={() => openQueue(checks.map((entryItem) => entryItem.uid))} />
              </>
            );
          })()}
          onKeySource={() => openView(`#key=${encodeURIComponent(detailSubject.fileId)}`)}
          onMerge={(merged) => setFileEdit(detailSubject.fileId, { merged })}
          onFormat={detailEntries.length > 0 && !aiRunning ? (format) => detailIds.forEach((id) => reread(id, { format })) : null}
          onSplit={
            variants && !locked
              ? (split) => {
                  setSplit(variants.key, split);
                  closeView();
                }
              : undefined
          }
        />
        {detailEntries.some((item) => item.status === 'reading') ? (
          <p className="im-line" role="status">
            {IMPORT.rereading}
          </p>
        ) : null}
      </div>
    );
  }

  // ── the preview ──
  const failed = entries.filter((entry) => entry.status === 'failed');
  const splitGroups = active.filter((subject) => subject.part === 1);
  const noKeySubjects = active.filter((subject) => subject.allNoKey);
  const spot = spotOpen ? spotCheck(subjects) : [];
  const singleFile = files.length === 1 ? files[0] : null;
  const singleFileOral = singleFile ? active.every((subject) => subject.test.length === 0 && subject.blocked.length === 0) : false;
  const imageLabels = totals.imageLost.map((item) => item.label).filter(Boolean);
  const progress = saving.progress;
  const nothingNew = Boolean(updatePlan && updatePlan.add.length === 0);
  const barLine =
    saving.status === 'failed'
      ? saving.error
      : saving.status === 'saving' && progress && progress.total > 0
        ? IMPORT.savingItems(progress.done, progress.total)
        : updateId
          ? updateMissing ?? (nothingNew ? IMPORT.updateNothing : null)
          : missing && (missing !== IMPORT.nameMissing || nameTried)
            ? missing
            : asOralExam
              ? IMPORT.nextLectures
              : null;
  const saveLabel =
    saving.status === 'saving'
      ? IMPORT.saving
      : updateId
        ? !updatePlan
          ? IMPORT.titleUpdate
          : nothingNew
            ? firstDiffer
              ? IMPORT.updateToKeys
              : IMPORT.updateDone
            : IMPORT.updateSave(updatePlan.add.length)
        : targetKind === 'container'
          ? joined.length > 0 && joined.length === active.length
            ? IMPORT.saveQuestions(joinedAdd)
            : IMPORT.saveAdd(active.length - joined.length)
          : IMPORT.save;

  /**
   * A file without keys asks one question (decision 34): paste the key, mark as you go, or read it as oral. A subject
   * made of variants asks it once for all its files (`fileIds`): each file takes its own section of a key file.
   */
  const noKeyBlock = (list: ReadonlyArray<{ key: string; title: string; fileId: string; fileIds: string[] }>, named: boolean) =>
    list.map((subject) => (
      <div key={`nokey-${subject.key}`} className="im-nokey">
        <p className="im-nokey-t">{named ? IMPORT.noKeyIn(subject.title) : IMPORT.noKeyTitle}</p>
        <p className="im-nokey-acts">
          <button type="button" className="sf-link" disabled={rereadLocked} onClick={() => openView(`#key=${encodeURIComponent(subject.fileId)}&paste`)}>
            {IMPORT.noKeyPaste}
          </button>
          <KeyFileButton
            label={IMPORT.noKeyFile}
            busy={rereadLocked}
            onFile={(chosen) => subject.fileIds.forEach((id) => reread(id, { keyFile: chosen, keySection: null }))}
          />
          <button type="button" className="sf-link" disabled={locked} onClick={() => subject.fileIds.forEach((id) => setFileEdit(id, { noKeyLater: true }))}>
            {IMPORT.noKeyLater}
          </button>
          <button type="button" className="sf-link" disabled={rereadLocked} onClick={() => subject.fileIds.forEach((id) => reread(id, { format: 'open' }))}>
            {IMPORT.noKeyOral}
          </button>
        </p>
        {/* «Подобрать ключи с ИИ» beside the other ways to a key: this subject's questions (owner, 2026-11-04) */}
        {(() => {
          const mine = aiCandidates.filter((candidate) => candidate.subjectKey === subject.key);
          return <AiKeysOffer count={mine.length} cost={keysAiPrice(mine)} busy={locked || keysRun.status === 'running'} onRun={() => void runAiKeys(subject.key)} />;
        })()}
        {files
          .filter((entry) => subject.fileIds.includes(entry.id))
          .map((withKeyFile) => (
            <div key={`sections-${withKeyFile.id}`}>
              {subject.fileIds.length > 1 && withKeyFile.result.key_file?.used === null ? (
                <p className="im-hint" data-muted="">
                  {withKeyFile.name}
                </p>
              ) : null}
              <KeyFileSections file={withKeyFile} busy={rereadLocked} onSection={(index) => reread(withKeyFile.id, { keySection: index })} />
            </div>
          ))}
      </div>
    ));
  const problemsLine = (list: ReadonlyArray<{ uid: string }>) =>
    list.length > 0 ? (
      <p className="im-line">
        {nb(IMPORT.problems(list.length))}{' '}
        <button type="button" className="sf-link" disabled={locked} onClick={() => openQueue(list.map((entry) => entry.uid))}>
          {IMPORT.problemsGo}
        </button>
      </p>
    ) : null;
  const failedFiles =
    failed.length > 0 ? (
      <ReadingList rows={readingRows.filter((row) => row.status === 'failed')} onRemove={removeEntry} onRetry={retryEntry} onFiles={addFiles} heading={false} />
    ) : null;
  const rereadingLine = rereading ? (
    <p className="im-line" role="status">
      {IMPORT.rereading}
    </p>
  ) : null;
  const pdfLine = files.some((file) => file.source === 'pdf') ? <p className="im-line" data-muted="">{IMPORT.pdfNote}</p> : null;
  // «Сомнительные места»: a file whose parse is unsure of some questions (bank_markup.confidence) — the review screen.
  const reviewLines = files
    .map((file) => ({ file, n: reviewCounts(file.result).doubtful }))
    .filter(({ n }) => n > 0)
    .map(({ file, n }) => (
      <p key={`review-${file.id}`} className="im-line">
        {REVIEW.pageLine(file.name, n)}{' '}
        <button type="button" className="sf-link" disabled={locked} onClick={() => openView(`#review=${encodeURIComponent(file.id)}`)}>
          {REVIEW.pageGo}
        </button>
      </p>
    ));

  // «Обновить из файла»: what the file brings to the subject; the notes speak of the new questions only.
  const updateNew = updatePlan?.add ?? [];
  const updateImages = updateNew.filter((item) => item.imageLost);
  const updateImageLabels = updateImages.map((item) => item.label).filter(Boolean);
  const updateBody =
    updateId && updatePlan && updateSubject && !updateRefused ? (
      <section className="im-found-sec" aria-label={IMPORT.found(1, source?.found ?? 0)}>
        <h2 className="im-found">{nb(IMPORT.found(1, source?.found ?? 0))}</h2>
        {failedFiles}
        {rereadingLine}
        <UpdatePreview subject={updateSubject} sources={sources} source={source} onSource={setSourceKey} plan={updatePlan} locked={locked} />
        {source && source.allNoKey && updateNew.length > 0 ? noKeyBlock([{ ...source, fileIds: source.fileIds }], false) : null}
        {problemsLine(shownProblems)}
        {updateImages.length > 0 ? (
          <p className="im-line" data-muted="">
            {nb(IMPORT.imageLost(updateImageLabels.length <= 5 ? updateImageLabels : [], updateImages.length))}
          </p>
        ) : null}
        {updatePlan.blocked.length > 0 ? <p className="im-line" data-muted="">{nb(IMPORT.blocked(updatePlan.blocked.length))}</p> : null}
        {source && source.skippedKinds > 0 ? <p className="im-line" data-muted="">{nb(IMPORT.notInPlan(source.skippedKinds))}</p> : null}
        {pdfLine}
      </section>
    ) : (
      updateNote
    );

  // A «вопросы и ответы» file among the read ones (the reader's note): the page says where such a file belongs.
  const answersFile = !updateId && entries.some((entry) => entry.result?.warnings.some((warning) => warning.code === 'answers_file'));
  const rows = (
    <section className="im-found-sec" aria-label={IMPORT.found(totals.subjects, totals.found)}>
      <h2 className="im-found">{nb(IMPORT.found(totals.subjects, totals.found))}</h2>
      {answersFile ? (
        <p className="im-line im-tickets" role="status">
          {nb(IMPORT.answersFile)}{' '}
          <Link className="sf-link" to={TICKETS_EDITOR_PATH}>
            {IMPORT.ticketsGo}
          </Link>
        </p>
      ) : null}
      {failedFiles}
      {rereadingLine}
      <SubjectRows subjects={active} disabled={locked} onOpen={(key) => openView(`#s=${encodeURIComponent(key)}`)} />
      {removedCount > 0 && !locked ? (
        <p className="im-line" data-muted="">
          {nb(IMPORT.removedSubjects(removedCount))}{' '}
          <button
            type="button"
            className="sf-link"
            onClick={() =>
              setEdits((current) => ({
                ...current,
                subjects: Object.fromEntries(Object.entries(current.subjects).map(([key, edit]) => [key, { ...edit, removed: false }])),
              }))
            }
          >
            {IMPORT.restoreSubjects}
          </button>
        </p>
      ) : null}

      {joined.map((subject) => (
        <p key={`join-${subject.key}`} className="im-line">
          {nb(IMPORT.joinLine(subject.title, joins[subject.key].plan.add.length, joins[subject.key].plan.same))}
        </p>
      ))}
      {noKeyBlock(
        noKeySubjects.map((subject) => ({ ...subject, fileIds: subject.files.map((file) => file.id) })),
        active.length > 1,
      )}
      {/* «Подобрать ключи с ИИ» for the keyless questions of the subjects that have keys otherwise (a subject without any
          key offers it in its own block above) */}
      {(() => {
        const asked = new Set(noKeySubjects.map((subject) => subject.key));
        const rest = aiCandidates.filter((candidate) => !asked.has(candidate.subjectKey));
        return <AiKeysOffer count={rest.length} cost={keysAiPrice(rest)} busy={locked || keysRun.status === 'running'} onRun={() => void runAiKeys(null)} />;
      })()}
      <AiKeysStatus run={keysRun} now={clock} />
      <AiKeysCheck count={aiChecks.length} busy={locked} label={IMPORT.problemsGo} onOpen={() => openQueue(aiChecks.map((entryItem) => entryItem.uid))} />
      {reviewLines}
      {problemsLine(previewProblems)}
      {splitGroups.map((subject) => (
        <p key={`split-${subject.key}`} className="im-line" data-muted="">
          {nb(IMPORT.split(subject.title.replace(/, часть 1$/, ''), subject.oralTotal, subject.parts))}
        </p>
      ))}
      {active
        .filter((subject) => subject.topicsTotal > 99)
        .map((subject) => (
          <p key={`topics-${subject.key}`} className="im-line" data-muted="">
            {nb(IMPORT.topicsMerged(subject.title, subject.topicsTotal))}
          </p>
        ))}
      {totals.imageLost.length > 0 ? (
        <p className="im-line" data-muted="">
          {nb(IMPORT.imageLost(imageLabels.length <= 5 ? imageLabels : [], totals.imageLost.length))}
        </p>
      ) : null}
      {totals.blocked > 0 ? <p className="im-line" data-muted="">{nb(IMPORT.blocked(totals.blocked))}</p> : null}
      {totals.skippedKinds > 0 ? <p className="im-line" data-muted="">{nb(IMPORT.notInPlan(totals.skippedKinds))}</p> : null}
      {totals.oral > 0 ? <p className="im-line" data-muted="">{nb(IMPORT.oralCost(totals.oral))}</p> : null}
      {totals.answerDropped > 0 ? <p className="im-line" data-muted="">{IMPORT.oralAnswers}</p> : null}
      {pdfLine}
    </section>
  );

  const details = (
    <div className="im-details">
      {totals.test > 0 && !updateId ? (
        <div>
          <button type="button" className="sf-link" data-muted="" aria-expanded={spotOpen} onClick={() => setSpotOpen((open) => !open)}>
            {IMPORT.spotCheck}
          </button>
          {spotOpen && spot.length > 0 ? (
            <div className="im-spot">
              <p className="im-spot-lede">{IMPORT.spotCheckLede}</p>
              <ul>
                {spot.map(({ subject, item }) => (
                  <li key={item.uid}>
                    <p className="im-spot-ctx">
                      {nb(
                        [subject, item.label ? `№ ${item.label}` : null, typeof item.variant === 'number' ? IMPORT.spotVariant(item.variant) : null]
                          .filter(Boolean)
                          .join(' · '),
                      )}
                    </p>
                    <p className="im-spot-q">{item.text}</p>
                    <p className="im-spot-a">
                      {`${IMPORT.spotCheckFile}: `}
                      {item.correct.map((index) => item.options[index]).join('; ')}
                    </p>
                  </li>
                ))}
              </ul>
              {singleFile || files.length > 0 ? (
                <p className="im-spot-wrong">
                  {`${IMPORT.spotCheckWrong} `}
                  <button type="button" className="sf-link" onClick={() => openView(`#key=${encodeURIComponent((singleFile ?? files[0]).id)}`)}>
                    {IMPORT.otherWay}
                  </button>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {singleFile && singleFile.source !== 'pdf' && !rereadLocked ? (
        <div>
          <button
            type="button"
            className="sf-link"
            data-muted=""
            onClick={() => reread(singleFile.id, { format: singleFileOral ? 'test' : 'open' })}
          >
            {singleFileOral ? IMPORT.readAsTest : IMPORT.readAsOral}
          </button>
        </div>
      ) : null}
      {!locked ? (
        <div>
          <AddFileLink onFiles={addFiles} />
        </div>
      ) : null}
    </div>
  );

  // The model's two helps with a new file, one quiet line: a name by the questions and topics for a file without
  // headings. Under the name field; where there is no name field (a subject added to an exam) — the topics alone.
  const aiLine = (withName: boolean) => {
    const nameLink = withName && nameQuestions.length >= 2;
    const topicsNote = topicsAi.status === 'none' ? IMPORT.topicsSuggestNone : topicsAi.status === 'done' && !topicItems ? IMPORT.topicsSuggestDone(topicsAi.titles) : topicsAi.status === 'failed' ? topicsAi.text : null;
    if (locked || (!nameLink && !topicItems && !topicsNote)) return null;
    const said = nameAi.status === 'failed' || nameAi.status === 'none' || topicsNote !== null;
    return (
      <p className="im-hint im-name-ai" data-muted="" role={said ? 'status' : undefined}>
        {nameAi.status === 'wait' ? (
          IMPORT.nameSuggestWait
        ) : topicsAi.status === 'wait' ? (
          IMPORT.topicsSuggestWait
        ) : (
          <>
            {nameLink ? (
              <button type="button" className="sf-link" title={IMPORT.nameSuggestPrice} onClick={suggestName}>
                {IMPORT.nameSuggest}
              </button>
            ) : null}
            {topicItems ? (
              <button type="button" className="sf-link" title={IMPORT.nameSuggestPrice} onClick={sortTopics}>
                {IMPORT.topicsSuggest}
              </button>
            ) : null}
            {nameLink && nameAi.status === 'none' ? <span className="im-name-ai-note">{IMPORT.nameSuggestNone}</span> : null}
            {nameLink && nameAi.status === 'failed' ? <span className="im-name-ai-note">{nameAi.text}</span> : null}
            {topicsNote ? <span className="im-name-ai-note">{topicsNote}</span> : null}
          </>
        )}
      </p>
    );
  };

  const nameField = showName ? (
    <div className="im-field">
      <label className="im-label" htmlFor={`${formId}-name`}>
        {targetKind === 'old' && oldExam ? nb(IMPORT.nameWith(oldExam.title, active.length)) : IMPORT.name}
      </label>
      <input
        id={`${formId}-name`}
        ref={nameRef}
        className="im-input"
        value={title}
        maxLength={200}
        placeholder={IMPORT.namePlaceholder}
        aria-invalid={nameTried && !title.trim() ? true : undefined}
        disabled={locked}
        onChange={(event) => setForm((current) => ({ ...current, title: event.target.value, titleTouched: true }))}
      />
      {aiLine(true)}
    </div>
  ) : null;

  const dateFields = showDate ? (
    <div className="im-field">
      {perSubject ? (
        <fieldset className="im-dates">
          <legend className="im-label">{IMPORT.date}</legend>
          {active.map((subject) => (
            <label key={subject.key} className="im-date-row">
              <span className="im-date-name">{subject.title}</span>
              <DateField
                className="im-input im-date"
                value={subject.date ?? ''}
                min={today}
                max={maxDay}
                disabled={locked}
                aria-label={IMPORT.subjectDate(subject.title)}
                onChange={(event) => setSubjectEdit(subject.key, { date: event.target.value || null })}
              />
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <label className="im-label" htmlFor={`${formId}-date`}>
            {IMPORT.date}
          </label>
          <DateField
            id={`${formId}-date`}
            className="im-input im-date"
            value={date}
            min={today}
            max={maxDay}
            disabled={locked}
            onChange={(event) => setForm((current) => ({ ...current, date: event.target.value, dateTouched: true }))}
          />
        </>
      )}
      {active.length > 1 ? (
        <button
          type="button"
          className="sf-link im-dates-switch"
          data-muted=""
          disabled={locked}
          onClick={() => setForm((current) => ({ ...current, perSubject: !current.perSubject }))}
        >
          {perSubject ? IMPORT.oneDate : IMPORT.dates}
        </button>
      ) : null}
      {!anyDate && !asOralExam && form.tempo !== 'fast' ? <p className="im-hint" data-muted="">{nb(IMPORT.noDate)}</p> : null}
    </div>
  ) : null;

  const minutesField = showMinutes ? (
    <div className="im-field">
      <span className="im-label" id={`${formId}-minutes`}>
        {IMPORT.minutes}
      </span>
      <PaperSelect
        ariaLabel={IMPORT.minutes}
        value={minutes}
        options={MINUTE_OPTIONS.map((value) => ({ value, label: IMPORT.minuteOption(value) }))}
        onChange={(value) => setForm((current) => ({ ...current, minutes: value }))}
        disabled={locked}
      />
      <span className="im-label im-tempo-label">{IMPORT.tempo}</span>
      <PaperSelect
        ariaLabel={IMPORT.tempo}
        value={form.tempo}
        options={TEMPO_OPTIONS.map((value) => ({ value, label: IMPORT.tempoOption(value) }))}
        onChange={(value) => setForm((current) => ({ ...current, tempo: value }))}
        disabled={locked}
      />
      {lines ? (
        <p className="im-hint">
          {nb(lines.line)}
          {lines.window ? (
            <>
              {' '}
              <button type="button" className="sf-link" data-muted="" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
                {SETTINGS.more}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {lines?.window && moreOpen ? <p className="im-hint" data-muted="">{nb(lines.window)}</p> : null}
    </div>
  ) : null;

  const targetField =
    !fromId && targetOptions.length > 1 ? (
      <div className="im-field">
        <span className="im-label">{IMPORT.target}</span>
        <PaperSelect
          ariaLabel={IMPORT.target}
          value={targetValue}
          options={targetOptions}
          onChange={(value) => setForm((current) => ({ ...current, target: value, titleTouched: false, dateTouched: false }))}
          disabled={locked}
        />
      </div>
    ) : null;

  const formBlock =
    targetField || nameField || dateFields || minutesField ? (
      <section className="im-form">
        {targetField}
        {nameField}
        {showName ? null : aiLine(false)}
        {dateFields}
        {minutesField}
      </section>
    ) : null;

  return (
    <div className="sf-page im-page" ref={frame.ref} data-frame={frame.size}>
      {header}
      {updateId ? (
        <div className="im-body im-body-update">
          {updateBody}
          {updatePlan && !updateRefused ? details : null}
        </div>
      ) : (
        <div className="im-body" data-side={frame.side ? '' : undefined}>
          <div className="im-main">
            {rows}
            {frame.side ? details : null}
          </div>
          {formBlock}
          {!frame.side ? details : null}
        </div>
      )}
      <div className="ex-cta im-cta" data-row={frame.side ? '' : undefined}>
        {barLine ? (
          <p className="ex-cta-why" role={saving.status === 'failed' ? 'alert' : 'status'} data-next={barLine === IMPORT.nextLectures ? '' : undefined}>
            {nb(barLine)}
          </p>
        ) : null}
        <button
          type="button"
          className="sf-primary"
          disabled={saving.status === 'saving' || Boolean(updateId && (!updatePlan || updateRefused))}
          aria-busy={saving.status === 'saving' || undefined}
          onClick={() => void runSave()}
        >
          {saveLabel}
        </button>
      </div>
    </div>
  );
}

