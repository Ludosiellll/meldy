/** The addresses of «Отправить»: the list of links, the settings of a new one, of one that is out, the game. */
import type { Uuid } from '../../types/container';

export const sendPath = (testId: Uuid): string => `/exams/c/${testId}/send`;
/** With this link opened. */
export const linkPath = (testId: Uuid, quizId: Uuid): string => `${sendPath(testId)}?link=${quizId}`;
export const newLinkPath = (testId: Uuid): string => `${sendPath(testId)}?new=1`;
export const linkSettingsPath = (testId: Uuid, quizId: Uuid): string => `${sendPath(testId)}?edit=${quizId}`;
export const resultsPath = (testId: Uuid, quizId: Uuid): string => `/exams/c/${testId}/quizzes/${quizId}`;
export const isSendPath = (pathname: string): boolean => /^\/exams\/c\/[^/]+\/send\/?$/.test(pathname);
