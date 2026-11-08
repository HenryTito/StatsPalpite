import { ApiError } from '../../../core/api/ApiError';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Texto para os códigos de erro do registro de palpite. Código conhecido
 * ganha uma frase que o usuário entende; o resto usa a mensagem da API.
 */
export function mensagemDeErro(caught: unknown, t: Translate): string {
  if (!(caught instanceof ApiError)) return t('common.error');

  const details = (caught.details ?? {}) as { limit?: number; remaining?: number };
  switch (caught.code) {
    case 'ALREADY_PREDICTED':
      return t('prediction.alreadyPredicted');
    case 'MATCH_STARTED':
      return t('prediction.matchStarted');
    case 'MATCH_CLOSED':
      return t('prediction.matchClosed');
    case 'SCORE_CONTRADICTS_CHOICE':
      return t('prediction.scoreMustMatch');
    case 'DAILY_BUDGET_EXCEEDED':
      return t('prediction.budgetExceeded', {
        limit: details.limit ?? 30,
        remaining: Math.max(0, details.remaining ?? 0),
      });
    case 'DUPLICATE_MATCH':
      return t('multi.duplicate');
    case 'BATCH_TOO_LARGE':
      return t('multi.tooLarge', { max: 10 });
    default:
      return caught.message;
  }
}
