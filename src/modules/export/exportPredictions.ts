import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { captureError } from '../../core/observability/sentry';
import { personalizationRepository } from '../../infrastructure/repositories/adminRepositories';

/**
 * Exportar o histórico de palpites em CSV e compartilhar (RF17).
 *
 * O CSV é montado no servidor (com escape e proteção contra fórmula, testados
 * lá); o app só grava no cache e abre o seletor do Android, de onde a pessoa
 * manda para o Drive, e-mail ou WhatsApp.
 */
export type ExportResult =
  | { ok: true; uri: string; rows: number }
  | { ok: false; reason: 'unavailable' | 'failed' };

export function csvFileName(now = new Date()): string {
  return `palpites-statspalpite-${now.toISOString().slice(0, 10)}.csv`;
}

/** Linhas de dados (sem cabeçalho e sem a linha vazia do fim). */
export function countCsvRows(csv: string): number {
  return Math.max(csv.trim().split(/\r?\n/).length - 1, 0);
}

export async function exportPredictionsCsv(): Promise<ExportResult> {
  try {
    if (!(await Sharing.isAvailableAsync())) return { ok: false, reason: 'unavailable' };

    const csv = await personalizationRepository.exportPredictionsCsv();
    const file = new File(Paths.cache, csvFileName());
    file.create({ overwrite: true });
    file.write(csv);

    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'StatsPalpite',
      UTI: 'public.comma-separated-values-text',
    });
    return { ok: true, uri: file.uri, rows: countCsvRows(csv) };
  } catch (error) {
    captureError(error, { feature: 'exportPredictionsCsv' });
    return { ok: false, reason: 'failed' };
  }
}
