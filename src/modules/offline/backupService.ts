import { getRandomBytes } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { actionStore } from './actionStore';
import { backupFileName, backupsToPrune, isBackupDue } from './domain/backupSchedule';
import { fromHex, toHex } from './domain/bytes';
import { open, seal, type SealedBackup } from './domain/cipher';
import { kv } from './localDb';
import { exportViewed, importViewed, type ViewedRow } from './matchCache';

/**
 * Backup automático criptografado no aparelho (RF67), nível Mínimo.
 *
 * A cada 24 h o histórico local e a fila de pendências viram um arquivo
 * cifrado na pasta de documentos do app; ficam os 3 mais recentes. A chave
 * nunca vai para o arquivo: mora no SecureStore (Keystore do Android).
 */

const KEY_NAME = 'statspalpite.backup.key';
const BACKUP_FORMAT = 1;

const lastBackupKey = (userId: string) => `backup:${userId}:lastAt`;

function backupDir(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

async function masterKey(): Promise<Uint8Array> {
  const stored = await SecureStore.getItemAsync(KEY_NAME);
  if (stored) return fromHex(stored);
  const key = getRandomBytes(32);
  await SecureStore.setItemAsync(KEY_NAME, toHex(key));
  return key;
}

type BackupContent = {
  format: number;
  userId: string;
  createdAt: string;
  viewed: ViewedRow[];
  queue: { type: string; payload: unknown; label: string | null; createdAt: string }[];
};

export type BackupInfo = { name: string; size: number; createdAt: string };

export async function createBackup(userId: string, now: Date = new Date()): Promise<BackupInfo> {
  const content: BackupContent = {
    format: BACKUP_FORMAT,
    userId,
    createdAt: now.toISOString(),
    viewed: await exportViewed(userId),
    queue: (await actionStore.list(userId, 'pending')).map((action) => ({
      type: action.type,
      payload: action.payload,
      label: action.label,
      createdAt: action.createdAt,
    })),
  };

  const sealed = seal(JSON.stringify(content), await masterKey(), getRandomBytes(16));
  const dir = backupDir();
  const name = backupFileName(now);
  const file = new File(dir, name);
  file.create({ overwrite: true });
  file.write(JSON.stringify(sealed));

  const names = dir.list().map((entry) => entry.name);
  backupsToPrune(names).forEach((old) => new File(dir, old).delete());

  await kv.set(lastBackupKey(userId), now.toISOString());
  return { name, size: file.size ?? 0, createdAt: now.toISOString() };
}

/** Chamado na abertura do app e na volta do segundo plano. */
export async function backupIfDue(userId: string): Promise<BackupInfo | null> {
  if (!isBackupDue(await kv.get(lastBackupKey(userId)))) return null;
  return createBackup(userId);
}

export async function lastBackupAt(userId: string): Promise<string | null> {
  return kv.get(lastBackupKey(userId));
}

export function listBackups(): BackupInfo[] {
  const dir = backupDir();
  return dir
    .list()
    .filter((entry): entry is File => entry instanceof File && entry.name.endsWith('.spbk'))
    .map((file) => ({
      name: file.name,
      size: file.size ?? 0,
      createdAt: file.info().modificationTime
        ? new Date(file.info().modificationTime as number).toISOString()
        : '',
    }))
    .sort((a, b) => (a.name < b.name ? 1 : -1));
}

/**
 * Restaura o backup mais recente. A verificação do HMAC recusa arquivo
 * adulterado ou de outra instalação antes de tocar no banco local.
 */
export async function restoreLatest(userId: string): Promise<{ restored: number } | null> {
  const [latest] = listBackups();
  if (!latest) return null;
  const sealed = JSON.parse(await new File(backupDir(), latest.name).text()) as SealedBackup;
  const content = JSON.parse(open(sealed, await masterKey())) as BackupContent;
  if (content.userId !== userId) throw new Error('backup de outra conta');
  const restored = await importViewed(userId, content.viewed);
  return { restored };
}
