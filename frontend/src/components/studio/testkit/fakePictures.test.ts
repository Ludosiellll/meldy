import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLES } from './examples';
import { createFakePictures } from './fakePictures';
import { createFakeSheet } from './fakeSheet';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:picture' }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const open = () => {
  const data = createFakeSheet(EXAMPLES.chemistry5());
  return { data, pictures: createFakePictures(data) };
};
const photo = new Blob(['x'], { type: 'image/png' });

describe('a picture on its way', () => {
  it('stands in its place once it is up, as one step', () => {
    const { data, pictures } = open();
    pictures.take({ kind: 'option', blockId: 'q1', index: 2 }, photo);
    expect(pictures.get().get('option:q1:2')).toEqual({ stage: 'upload', url: 'blob:picture' });
    vi.advanceTimersByTime(900);
    expect(pictures.get().size).toBe(0);
    expect(data.get().questions.get('q1')!.draft.options[2].pictures).toEqual(['blob:picture']);
    data.undo();
    expect(data.get().questions.get('q1')!.draft.options[2].pictures).toEqual([]);
  });
  it('stays with its words when it did not go, and goes again', () => {
    const { data, pictures } = open();
    pictures.online(false);
    pictures.take({ kind: 'cover', blockId: 'cover' }, photo);
    vi.advanceTimersByTime(900);
    const note = pictures.get().get('cover:cover')!;
    expect(note).toMatchObject({ failed: 'Не\u00a0загрузилась' });
    pictures.online(true);
    if ('again' in note) note.again();
    vi.advanceTimersByTime(900);
    expect(data.get().doc.blocks[0]).toMatchObject({ type: 'cover', image: 'blob:picture' });
  });
  it('says what is not a picture', () => {
    const { pictures } = open();
    pictures.take({ kind: 'stem', blockId: 'q1' }, new Blob(['x'], { type: 'text/plain' }));
    expect(pictures.get().get('stem:q1')).toMatchObject({ url: null });
  });
});
