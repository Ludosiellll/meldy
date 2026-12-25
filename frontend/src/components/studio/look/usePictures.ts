import { useEffect, useState } from 'react';
import { COVER_BUCKET, coverUrl, PICTURE_BUCKET, picturePath, pictureUrl, preparePicture, uploadPicture } from '../../../api/itemPictures';
import { pictureKey, type PictureNote, type SheetData, type SheetPictures, type SheetPictureTarget } from '../../../types/sheet';
import type { TestDoc } from '../../../types/testDoc';
import { sheetWords } from '../copySheet';
import { STUDIO } from '../copyStudio';
import type { UploadStage } from '../pictures';
import { placePicture } from './placePicture';

/**
 * The pictures of the constructor (types/sheet.ts SheetPictures): one uploader for the sheet and the look. A picture of
 * the page goes to the public bucket, a picture of a question to the private one; both are named by their bytes. Only
 * a picture that is up is put on its place, so the page never points at one that is not there.
 */

/** A private picture that could not be read is asked for again after this long. */
const READ_AGAIN_MS = 10_000;

const ofQuestion = (target: SheetPictureTarget): boolean => target.kind === 'stem' || target.kind === 'option';

type Sent = { path: string; blob: Blob } | 'type' | 'size' | 'heic' | 'refused';
async function send(testId: string, file: Blob, bucket: string, onStage: (stage: UploadStage) => void): Promise<Sent> {
  const made = await preparePicture(file, { onStage });
  if (typeof made === 'string') return made;
  const path = picturePath(testId.toLowerCase(), made.id, made.blob.type);
  // Neither bucket takes a BMP, and a browser that cannot redraw one leaves it as it is.
  if (!path || made.blob.type === 'image/bmp') return 'type';
  onStage('upload');
  return (await uploadPicture(path, made.blob, bucket)) === 'kept' ? { path, blob: made.blob } : 'refused';
}

/** The pictures that belong to the page itself. A path says nothing of its bucket, its place does. */
function pagePictures(doc: TestDoc): Set<string> {
  const paths = new Set<string>();
  const add = (path: string | null) => { if (path) paths.add(path); };
  for (const block of doc.blocks) {
    if (block.type === 'cover') add(block.image);
    else if (block.type === 'image') add(block.path);
  }
  if (doc.theme.background.kind === 'image') add(doc.theme.background.path);
  for (const band of doc.results.bands) add(band.image);
  return paths;
}

/** The option or the message the file was given to, found again by its words if its place has changed meanwhile. */
function follow(data: SheetData, target: SheetPictureTarget): () => SheetPictureTarget {
  const lines = (): string[] | null =>
    target.kind === 'option' ? data.get().questions.get(target.blockId)?.draft.options.map((option) => option.text) ?? null
    : target.kind === 'band' ? data.get().doc.results.bands.map((band) => `${band.title}\n${band.text}`)
    : null;
  const words = target.kind === 'option' || target.kind === 'band' ? lines()?.[target.index] : undefined;
  return () => {
    if (words === undefined || !(target.kind === 'option' || target.kind === 'band')) return target;
    const now = lines();
    const at = now && now[target.index] !== words ? now.indexOf(words) : -1;
    return at < 0 ? target : { ...target, index: at };
  };
}

export interface Pictures extends SheetPictures {
  /** The page is closed: the addresses of the pictures kept in the browser are given back. */
  close: () => void;
}

export function createPictures(data: SheetData): Pictures {
  let notes: ReadonlyMap<string, PictureNote> = new Map();
  const listeners = new Set<() => void>();
  const tell = () => { for (const heard of [...listeners]) heard(); };
  /** What has just gone up is shown from the browser: no second way there and back. */
  const own = new Map<string, string>();
  const read = new Map<string, string>();
  const reading = new Set<string>();
  /** The last file given to each place: an earlier one that comes up later does not take its place. */
  const latest = new Map<string, number>();
  let count = 0;
  let page: { doc: TestDoc; paths: Set<string> } | null = null;

  const note = (key: string, next: PictureNote | null) => {
    const was = notes.get(key);
    const all = new Map(notes);
    if (next) all.set(key, next);
    else all.delete(key);
    notes = all;
    if (was?.url && was.url !== next?.url) URL.revokeObjectURL(was.url);
    tell();
  };

  const take = (target: SheetPictureTarget, file: Blob) => {
    const words = sheetWords(data.get().exam).picture;
    const key = pictureKey(target);
    const run = (count += 1);
    latest.set(key, run);
    const url = URL.createObjectURL(file);
    const home = follow(data, target);
    const last = () => latest.get(key) === run;
    const fail = (failed: string, again: () => void) => { if (last()) note(key, { failed, url, again }); };
    note(key, { stage: 'read', url });
    data.ownId().then((testId) => send(testId, file, ofQuestion(target) ? PICTURE_BUCKET : COVER_BUCKET, (stage) => { if (last()) note(key, { stage, url }); }))
      .catch((): Sent => 'refused')
      .then((sent) => {
        if (sent === 'refused') return fail(words.failed, () => take(target, file));
        if (typeof sent === 'string') return fail({ type: words.wrong, size: STUDIO.pictureSize, heic: STUDIO.pictureHeic }[sent], () => pick(target));
        // The words of a question hold several pictures; every other place holds one, and the last file given wins.
        if (!last() && target.kind !== 'stem') return;
        if (!own.has(sent.path)) own.set(sent.path, URL.createObjectURL(sent.blob));
        placePicture(data, home(), sent.path);
        if (last()) note(key, null);
      });
  };

  const pick = (target: SheetPictureTarget) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (file) take(target, file);
    });
    input.addEventListener('cancel', () => input.remove());
    // In the page: Safari on a phone forgets the answer of one that is not.
    document.body.append(input);
    input.click();
  };

  const urlOf = (path: string): string | null => {
    const kept = own.get(path) ?? read.get(path);
    if (kept) return kept;
    const { doc } = data.get();
    if (page?.doc !== doc) page = { doc, paths: pagePictures(doc) };
    if (page.paths.has(path)) return coverUrl(path);
    if (!reading.has(path)) {
      reading.add(path);
      pictureUrl(path).then(
        (url) => { read.set(path, url); tell(); },
        () => { window.setTimeout(() => reading.delete(path), READ_AGAIN_MS); },
      );
    }
    return null;
  };

  return {
    get: () => notes,
    subscribe: (heard) => {
      listeners.add(heard);
      return () => listeners.delete(heard);
    },
    take, pick, urlOf,
    close: () => {
      for (const url of own.values()) URL.revokeObjectURL(url);
      for (const { url } of notes.values()) if (url) URL.revokeObjectURL(url);
      own.clear();
    },
  };
}

/** One for the whole constructor: the frame makes it and hands it to the sheet and to the look. */
export function usePictures(data: SheetData): SheetPictures {
  const [pictures] = useState(() => createPictures(data));
  useEffect(() => () => pictures.close(), [pictures]);
  return pictures;
}
