import type { SheetData, SheetPictureTarget } from '../../../types/sheet';

/** Puts a picture that is up where it belongs: one act of the data, one step back. */
export function placePicture(data: SheetData, target: SheetPictureTarget, path: string): void {
  if (target.kind === 'stem') data.edit(target.blockId, (draft) => ({ ...draft, stemPictures: [...draft.stemPictures, path] }));
  else if (target.kind === 'option') data.edit(target.blockId, (draft) => ({ ...draft, options: draft.options.map((option, at) => (at === target.index ? { ...option, pictures: [path] } : option)) }));
  else if (target.kind === 'cover') data.setHead({ image: path });
  else if (target.kind === 'image') {
    const block = data.get().doc.blocks.find((one) => one.id === target.blockId);
    if (block?.type === 'image') data.setPart({ ...block, path });
  } else if (target.kind === 'background') data.change((doc) => ({ ...doc, theme: { ...doc.theme, background: { kind: 'image', path, dim: 20 } } }));
  else data.change((doc) => ({ ...doc, results: { ...doc.results, bands: doc.results.bands.map((band, at) => (at === target.index ? { ...band, image: path } : band)) } }));
}
