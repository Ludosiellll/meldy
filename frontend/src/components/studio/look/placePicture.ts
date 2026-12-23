import type { SheetData, SheetPictureTarget } from '../../../types/sheet';

/** How dark a new background is made. */
const DIM = 20;

/** Puts a picture that is up where it belongs: one act of the data, one step back. */
export function placePicture(data: SheetData, target: SheetPictureTarget, path: string): void {
  if (target.kind === 'stem') data.edit(target.blockId, (draft) => (draft.stemPictures.includes(path) ? draft : { ...draft, stemPictures: [...draft.stemPictures, path] }));
  else if (target.kind === 'option') data.edit(target.blockId, (draft) => ({ ...draft, options: draft.options.map((option, at) => (at === target.index ? { ...option, pictures: [path] } : option)) }));
  else if (target.kind === 'cover') data.setHead({ image: path });
  else if (target.kind === 'image') {
    const block = data.get().doc.blocks.find((one) => one.id === target.blockId);
    if (block?.type === 'image') data.setPart({ ...block, path });
  } else if (target.kind === 'background') {
    // Another picture stays as dark as the author has made the one before it.
    data.change((doc) => ({ ...doc, theme: { ...doc.theme, background: { kind: 'image', path, dim: doc.theme.background.kind === 'image' ? doc.theme.background.dim : DIM } } }));
  } else data.change((doc) => ({ ...doc, results: { ...doc.results, bands: doc.results.bands.map((band, at) => (at === target.index ? { ...band, image: path } : band)) } }));
}
