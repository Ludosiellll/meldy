import type { AnalysisSettings, CoreSectionName } from '../types';
import { httpErrorFromResponse, StreamError, STREAM_MESSAGES } from '../api/sseStream';
import { parseGrounding, sectionHasContent } from '../utils/analysisSections';
import type { RecognizedSource } from '../lib/lectureFormats';
import { ConversationError } from './conversation/persistence';

/**
 * One section of a lecture asked of the server (POST /api/analyze/section): «Создать … заново» of ResultsPanel and
 * «Сделать конспект и карточки» of a lecture saved as text (ResultsPanelTextOnly).
 */

/** Сервер принимает до 300 000 символов: столько же видел и сам анализ. */
const SECTION_TEXT_LIMIT = 300_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ответы ИИ-сервиса с кодом (AIError): 5xx-тексты сервера не показываются, но код говорит, что случилось. */
const AI_ERROR_MESSAGES: Record<string, string> = {
  ai_busy: 'Сервис ИИ сейчас занят. Подождите минуту и попробуйте ещё раз.',
  ai_failed: 'ИИ-сервис сейчас не ответил. Попробуйте ещё раз.',
  ai_timeout: 'ИИ-сервис не ответил вовремя. Попробуйте ещё раз.',
  ai_unconfigured: 'ИИ-сервис временно недоступен.',
};

export function sectionErrorMessage(error: unknown): string {
  if (error instanceof StreamError && error.code && AI_ERROR_MESSAGES[error.code]) return AI_ERROR_MESSAGES[error.code];
  if (error instanceof StreamError || error instanceof ConversationError || error instanceof Error) return error.message;
  return 'Не удалось создать раздел. Попробуйте ещё раз.';
}

function settingsBody(settings?: AnalysisSettings) {
  if (!settings) return undefined;
  return {
    summary_detail: settings.summaryDetail,
    flashcard_count: settings.flashcardCount,
    quiz_count: settings.quizCount,
    quiz_difficulty: settings.quizDifficulty,
    quiz_type: settings.quizType,
  };
}

/**
 * POST /api/analyze/section: один раздел по исходному тексту. Раздел, который не получился в анализе
 * своего материала, сервер создаёт бесплатно по сохранённому тексту (по material_id); иначе — по цене
 * AI_COSTS.analysisSection (lib/plans.ts). recognized — как получен текст (summary_json.recognized): раздел
 * лекции из записи сервер просит у модели, как её анализ.
 */
export async function requestSection(
  section: CoreSectionName,
  text: string,
  materialId: string,
  settings?: AnalysisSettings,
  recognized?: RecognizedSource,
  signal?: AbortSignal,
) {
  let response: Response;
  try {
    response = await fetch('/api/analyze/section', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        section,
        text: text.slice(0, SECTION_TEXT_LIMIT),
        material_id: materialId,
        settings: settingsBody(settings),
        recognized,
      }),
      signal,
    });
  } catch {
    throw new Error(STREAM_MESSAGES.network);
  }
  if (!response.ok) throw await httpErrorFromResponse(response);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('Сервер вернул непонятный ответ. Попробуйте ещё раз.');
  }
  if (!isRecord(data) || !sectionHasContent(section, data.result)) {
    throw new Error('ИИ вернул пустой ответ. Попробуйте ещё раз.');
  }
  return { result: data.result as Record<string, unknown>, grounding: parseGrounding(data.grounding) };
}
