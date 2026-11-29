/** Regras de quando fazer backup (RF67) e de quantos guardar. */

export const BACKUP_INTERVAL_HOURS = 24;
export const BACKUPS_TO_KEEP = 3;

export function isBackupDue(lastBackupAt: string | null, now: Date = new Date()): boolean {
  if (!lastBackupAt) return true;
  return now.getTime() - new Date(lastBackupAt).getTime() >= BACKUP_INTERVAL_HOURS * 3600 * 1000;
}

/** Nome do arquivo com a data, para a ordem alfabética ser a cronológica. */
export function backupFileName(now: Date = new Date()): string {
  return `backup-${now.toISOString().replace(/[:.]/g, '-')}.spbk`;
}

/** Os mais antigos além do limite, para apagar. */
export function backupsToPrune(names: string[], keep: number = BACKUPS_TO_KEEP): string[] {
  const backups = names.filter((name) => /^backup-.*\.spbk$/.test(name)).sort();
  return backups.slice(0, Math.max(0, backups.length - keep));
}
