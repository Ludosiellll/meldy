/** The addresses of the tests and of their constructor. */

/** «Экзамены» showing the tests (the «Экзамены | Тесты» switch). */
export const TESTS_PATH = '/exams?view=tests';
/** An empty sheet: the test is made with its first word (pages/test/StudioPage.tsx). */
export const NEW_TEST_PATH = '/tests/new';
/** The same with «Вставить готовые вопросы» open: where the quick test was. */
export const PASTE_PATH = '/tests/new?paste=1';
/** The questions of a test. */
export const studioPath = (testId: string): string => `/exams/c/${testId}/studio`;
