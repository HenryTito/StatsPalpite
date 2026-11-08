import { useCallback } from 'react';

import { ApiError } from '../../../core/api/ApiError';
import type { PublicPrediction } from '../../../core/api/types';
import { predictionRepository } from '../../../infrastructure/repositories/apiRepositories';
import { alternarCurtida, alternarReacao } from '../../../modules/social/domain/feed';

/**
 * Curtida e reação com atualização otimista: aplica na hora, troca pela
 * resposta da API e, se a chamada falhar, volta ao estado anterior.
 */
export function useSocialActions(
  update: (item: PublicPrediction) => void,
  onError?: (error: ApiError) => void,
) {
  const run = useCallback(
    async (
      item: PublicPrediction,
      optimistic: PublicPrediction['social'],
      call: () => Promise<PublicPrediction['social']>,
    ) => {
      update({ ...item, social: optimistic });
      try {
        const social = await call();
        update({ ...item, social });
      } catch (caught) {
        update(item);
        onError?.(caught instanceof ApiError ? caught : ApiError.offline());
      }
    },
    [update, onError],
  );

  const toggleLike = useCallback(
    (item: PublicPrediction) =>
      run(item, alternarCurtida(item.social), () =>
        item.social.likedByMe
          ? predictionRepository.unlike(item.id)
          : predictionRepository.like(item.id),
      ),
    [run],
  );

  const react = useCallback(
    (item: PublicPrediction, emoji: string) =>
      run(item, alternarReacao(item.social, emoji), () =>
        predictionRepository.react(item.id, emoji),
      ),
    [run],
  );

  return { toggleLike, react };
}
