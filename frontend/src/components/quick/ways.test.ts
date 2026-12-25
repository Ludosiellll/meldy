import { describe, expect, it } from 'vitest';
import { backLinkFor, hidesBottomNav, NAV_ITEMS, sectionOf } from '../Layout';
import { safeReturnTo, withReturn } from '../../lib/returnTo';
import { signedInPageOf } from '../../lib/prefetch';
import { chapterIndexFor, GUIDE_CHAPTERS } from '../guide/chapters';
import { sendPath } from '../send/paths';
import { NEW_TEST_PATH, PASTE_PATH } from './paths';

/* The ways to a new test and to the sending: the menu, sign-up's way back, the page's own load, the guide. */

describe('the constructor in the app’s frame', () => {
  it('lives in «Экзамены»: the tab stays lit, no sixth tab', () => {
    expect(NAV_ITEMS).toHaveLength(5);
    expect(sectionOf(NEW_TEST_PATH)?.label).toBe('Экзамены');
    expect(sectionOf(sendPath('c-1'))?.label).toBe('Экзамены');
  });

  it('has its own way back: a new test and the sending hide the phone’s tabs as the sheet does', () => {
    expect([NEW_TEST_PATH, sendPath('c-1'), '/exams/c/c-1/studio'].map(hidesBottomNav)).toEqual([true, true, true]);
  });

  it('sign-up comes back to it, by the old address of the quick test too', () => {
    expect(safeReturnTo(PASTE_PATH)).toBe('/tests/new?paste=1');
    expect(withReturn('/register', '/tests/quick')).toBe('/register?next=%2Ftests%2Fquick');
  });

  it('its page loads with the shell when it is the first screen', () => {
    expect([NEW_TEST_PATH, '/tests/quick', sendPath('c-1')].map(signedInPageOf)).toEqual(['StudioPage', 'StudioPage', 'StudioPage']);
  });

  it('«?» there opens the «Тесты» chapter', () => {
    expect([NEW_TEST_PATH, sendPath('c-1')].map((path) => GUIDE_CHAPTERS[chapterIndexFor(path)].id)).toEqual(['tests', 'tests']);
  });
});
