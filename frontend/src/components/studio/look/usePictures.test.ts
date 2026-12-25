import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COVER_BUCKET, PICTURE_BUCKET, pictureUrl, preparePicture, uploadPicture } from '../../../api/itemPictures';
import type { SheetPictureTarget } from '../../../types/sheet';
import { sheetWords } from '../copySheet';
import { EXAMPLES } from '../testkit/examples';
import { createFakeSheet } from '../testkit/fakeSheet';
import { createPictures } from './usePictures';

vi.mock('../../../api/itemPictures', async (whole) => ({
  ...(await whole<typeof import('../../../api/itemPictures')>()),
  preparePicture: vi.fn(),
  uploadPicture: vi.fn(),
  pictureUrl: vi.fn(),
  // The fake test has a plain name instead of a uuid.
  picturePath: (test: string, id: string, type: string) => (type === 'image/png' ? `${test}/${id}.png` : null),
  coverUrl: (path: string) => `public/${path}`,
}));

const COVER: SheetPictureTarget = { kind: 'cover', blockId: 'cover' };
const WORDS = sheetWords(false).picture;
const photo = (words = 'x') => new Blob([words], { type: 'image/png' });
/** An upload held until the test lets it go. */
const held = <T,>() => { let go!: (value: T) => void; const wait = new Promise<T>((done) => { go = done; }); return { go, wait }; };
const settle = () => vi.advanceTimersByTimeAsync(0);
let urls = 0;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:${(urls += 1)}`), revokeObjectURL: vi.fn() }));
  let made = 0;
  vi.mocked(preparePicture).mockImplementation(async (blob) => ({ id: String((made += 1)).padStart(64, '0'), blob }));
  vi.mocked(uploadPicture).mockResolvedValue('kept');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const open = () => {
  const data = createFakeSheet(EXAMPLES.chemistry5(), { pause: 0 });
  return { data, pictures: createPictures(data), cover: () => data.get().doc.blocks.find((block) => block.type === 'cover')?.image };
};

describe('a picture on its way', () => {
  it('is on its place only when it is up, and one step takes it back', async () => {
    const { data, pictures, cover } = open();
    const up = held<'kept'>();
    vi.mocked(uploadPicture).mockReturnValue(up.wait);
    pictures.take(COVER, photo());
    expect(pictures.get().get('cover:cover')).toMatchObject({ stage: 'read' });
    await settle();
    expect(pictures.get().get('cover:cover')).toMatchObject({ stage: 'upload' });
    expect(cover()).toBeFalsy();
    up.go('kept');
    await settle();
    expect(pictures.get().size).toBe(0);
    expect(cover()).toMatch(/\.png$/);
    data.undo();
    expect(cover()).toBeFalsy();
  });

  it('goes to the bucket of its place', async () => {
    const { pictures } = open();
    pictures.take(COVER, photo());
    await settle();
    pictures.take({ kind: 'stem', blockId: 'q1' }, photo());
    await settle();
    expect(vi.mocked(uploadPicture).mock.calls.map(([, , bucket]) => bucket)).toEqual([COVER_BUCKET, PICTURE_BUCKET]);
  });

  it('says that it did not go and takes the same file again', async () => {
    const { pictures, cover } = open();
    vi.mocked(uploadPicture).mockRejectedValueOnce(new Error('offline'));
    pictures.take(COVER, photo());
    await settle();
    const note = pictures.get().get('cover:cover');
    expect(note).toMatchObject({ failed: WORDS.failed });
    if (note && 'failed' in note) note.again();
    await settle();
    expect(cover()).toMatch(/\.png$/);
    expect(pictures.get().size).toBe(0);
  });

  it('names what cannot be taken', async () => {
    const { pictures } = open();
    vi.mocked(preparePicture).mockResolvedValue('type');
    pictures.take(COVER, new Blob(['x'], { type: 'text/plain' }));
    await settle();
    expect(pictures.get().get('cover:cover')).toMatchObject({ failed: WORDS.wrong });
  });

  it('lets the last file given win, whichever comes up first', async () => {
    const { pictures, cover } = open();
    const slow = held<'kept'>();
    vi.mocked(uploadPicture).mockReturnValueOnce(slow.wait);
    pictures.take(COVER, photo('first'));
    await settle();
    pictures.take(COVER, photo('second'));
    await settle();
    const now = cover();
    slow.go('kept');
    await settle();
    expect(cover()).toBe(now);
  });

  it('keeps every picture given to the words of a question', async () => {
    const { data, pictures } = open();
    pictures.take({ kind: 'stem', blockId: 'q1' }, photo('a'));
    pictures.take({ kind: 'stem', blockId: 'q1' }, photo('b'));
    await settle();
    expect(data.get().questions.get('q1')!.draft.stemPictures).toHaveLength(2);
  });

  it('follows an option whose row has moved', async () => {
    const { data, pictures } = open();
    const up = held<'kept'>();
    vi.mocked(uploadPicture).mockReturnValue(up.wait);
    pictures.take({ kind: 'option', blockId: 'q1', index: 2 }, photo());
    await settle();
    data.edit('q1', (draft) => ({ ...draft, options: [draft.options[2], draft.options[0], draft.options[1], draft.options[3]] }));
    up.go('kept');
    await settle();
    expect(data.get().questions.get('q1')!.draft.options.map((option) => option.pictures.length)).toEqual([1, 0, 0, 0]);
  });
});

describe('the address of a picture', () => {
  it('is the browser’s own for one that has just gone up', async () => {
    const { pictures, cover } = open();
    pictures.take(COVER, photo());
    await settle();
    expect(pictures.urlOf(cover()!)).toMatch(/^blob:/);
  });
  it('is public for the page, and read with a sign-in for a question', async () => {
    const { data, pictures } = open();
    data.setHead({ image: 'a/page.png' });
    expect(pictures.urlOf('a/page.png')).toBe('public/a/page.png');
    vi.mocked(pictureUrl).mockResolvedValue('blob:read');
    const heard = vi.fn();
    pictures.subscribe(heard);
    expect(pictures.urlOf('a/question.png')).toBeNull();
    pictures.urlOf('a/question.png');
    await settle();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(pictures.urlOf('a/question.png')).toBe('blob:read');
    expect(pictureUrl).toHaveBeenCalledTimes(1);
  });
  it('is asked for again a while after it could not be read', async () => {
    const { pictures } = open();
    vi.mocked(pictureUrl).mockRejectedValue(new Error('offline'));
    pictures.urlOf('a/question.png');
    await settle();
    pictures.urlOf('a/question.png');
    expect(pictureUrl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    pictures.urlOf('a/question.png');
    expect(pictureUrl).toHaveBeenCalledTimes(2);
  });
});
