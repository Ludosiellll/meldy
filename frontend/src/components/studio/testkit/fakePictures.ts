/**
 * The pictures of the constructor without a server (types/sheet.ts SheetPictures): a file goes «up» in a moment and
 * stands where it was asked for; with no network it stays with its words and «Ещё раз». Beside fakeSheet.ts.
 */
import { pictureKey, type PictureNote, type SheetData, type SheetPictures, type SheetPictureTarget } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { placePicture } from '../look/placePicture';

export interface FakePictures extends SheetPictures {
  /** The next files do not go. */
  online: (on: boolean) => void;
}

export function createFakePictures(data: SheetData, pause = 900): FakePictures {
  let notes: ReadonlyMap<string, PictureNote> = new Map();
  let online = true;
  const heard = new Set<() => void>();
  const note = (target: SheetPictureTarget, next: PictureNote | null) => {
    const now = new Map(notes);
    if (next) now.set(pictureKey(target), next);
    else now.delete(pictureKey(target));
    notes = now;
    for (const listener of [...heard]) listener();
  };
  const take = (target: SheetPictureTarget, file: Blob) => {
    const words = sheetWords(data.get().exam).picture;
    if (!file.type.startsWith('image/')) { note(target, { failed: words.wrong, url: null, again: () => pick(target) }); return; }
    const url = URL.createObjectURL(file);
    note(target, { stage: 'upload', url });
    window.setTimeout(() => {
      if (!online) { note(target, { failed: words.failed, url, again: () => take(target, file) }); return; }
      note(target, null);
      placePicture(data, target, url);
    }, pause);
  };
  const pick = (target: SheetPictureTarget) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.onchange = () => { if (input.files?.[0]) take(target, input.files[0]); };
    input.click();
  };
  return {
    get: () => notes,
    subscribe: (listener) => { heard.add(listener); return () => heard.delete(listener); },
    pick, take, urlOf: (path) => path, online: (on) => { online = on; },
  };
}
