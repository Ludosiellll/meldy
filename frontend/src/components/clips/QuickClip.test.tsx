import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StepClip from './StepClip';
import { STEP_CLIPS } from './index';
import { sendWords, TESTS } from '../send/copySend';
import { sheetWords } from '../studio/copySheet';
import { STUDIO } from '../studio/copyStudio';

/* «Новый тест» as a how-to clip: the teacher's first card of the first run. */

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the clip of a new test', () => {
  it('shows the screens in their own words: the door, the paste, the sheet, the settings, the link', () => {
    const { container } = render(<StepClip clip={STEP_CLIPS.quick} active={false} />);
    const sheet = sheetWords(false);
    const send = sendWords(false);
    const words = container.textContent ?? '';
    for (const word of [TESTS.add, sheet.start.paste, sheet.paste.add(3), send.title, send.rows.review.label, send.get, send.link.copy]) {
      expect(words).toContain(word);
    }
  });

  it('its lines are short and say what to press', () => {
    const captions = STEP_CLIPS.quick.steps.map((step) => step.caption.replace(/\u00a0/g, ' '));
    expect(captions).toEqual([
      'Откройте «Тесты» и нажмите «Новый тест».',
      'Вставьте вопросы из Word или напишите их на листе.',
      'Нажмите на верный вариант, если он не отмечен.',
      'Нажмите «Отправить ученикам», затем «Получить ссылку».',
    ]);
    for (const caption of captions) expect(caption).not.toMatch(/—|·/);
  });
});

describe('«Как ученик пишет» of the teacher’s first run', () => {
  it('starts at the student’s phone: the studio’s «Отправить по ссылке» is not the way of a new test', () => {
    const captions = STEP_CLIPS.quizStudent.steps.map((step) => step.caption);
    expect(captions).toEqual(STEP_CLIPS.quizLink.steps.slice(1).map((step) => step.caption));
    expect(captions.join(' ')).not.toContain(STUDIO.send);
    expect(STEP_CLIPS.quizStudent.steps[0].at).toBe(0);
    expect(STEP_CLIPS.quizStudent.total).toBeLessThan(STEP_CLIPS.quizLink.total);
    for (const step of STEP_CLIPS.quizStudent.steps) expect(step.still).toBeLessThan(STEP_CLIPS.quizStudent.total);
  });
});
