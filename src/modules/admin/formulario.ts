import type { AdminField } from '../../core/api/types';

/**
 * Formulário genérico do painel (B087), sem React.
 *
 * O backend descreve os campos a partir do model; aqui eles viram texto para
 * os inputs e voltam a ter tipo para a API. Na edição só vão os campos que
 * mudaram: um PATCH com tudo regravaria valores que outro admin acabou de
 * alterar.
 */
export type FormValues = Record<string, string>;
export type FormErrors = Record<string, string>;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Data e hora no fuso do aparelho, como o admin digita: AAAA-MM-DD HH:MM. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Lê AAAA-MM-DD HH:MM no fuso do aparelho. Devolve null se não for válido. */
export function parseDateTime(text: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const date = new Date(y, mo - 1, d, h, mi);
  // new Date(2026, 1, 31) vira 3 de março: recusa em vez de corrigir calado.
  if (date.getMonth() !== mo - 1 || date.getDate() !== d || h > 23 || mi > 59) return null;
  return date.toISOString();
}

export function toFormValues(
  record: Record<string, unknown> | null,
  fields: AdminField[],
): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    const raw = record?.[field.name];
    if (raw === null || raw === undefined) values[field.name] = '';
    else if (field.type === 'datetime') values[field.name] = formatDateTime(String(raw));
    else if (field.type === 'boolean') values[field.name] = raw ? 'true' : 'false';
    else values[field.name] = String(raw);
  }
  return values;
}

type Converted = { ok: true; value: unknown } | { ok: false; error: string };

function convert(field: AdminField, text: string): Converted {
  const trimmed = text.trim();
  if (trimmed === '') {
    if (field.required || !field.nullable) return { ok: false, error: 'required' };
    return { ok: true, value: null };
  }
  switch (field.type) {
    case 'integer': {
      if (!/^-?\d+$/.test(trimmed)) return { ok: false, error: 'integer' };
      const value = Number(trimmed);
      if (field.min !== undefined && value < field.min) return { ok: false, error: 'min' };
      if (field.max !== undefined && value > field.max) return { ok: false, error: 'max' };
      return { ok: true, value };
    }
    case 'decimal': {
      const value = Number(trimmed.replace(',', '.'));
      if (Number.isNaN(value)) return { ok: false, error: 'number' };
      if (field.min !== undefined && value < field.min) return { ok: false, error: 'min' };
      if (field.max !== undefined && value > field.max) return { ok: false, error: 'max' };
      return { ok: true, value };
    }
    case 'boolean':
      return { ok: true, value: trimmed === 'true' };
    case 'datetime': {
      const value = parseDateTime(trimmed);
      return value ? { ok: true, value } : { ok: false, error: 'datetime' };
    }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
        ? { ok: true, value: trimmed }
        : { ok: false, error: 'date' };
    case 'enum':
      return field.values?.includes(trimmed)
        ? { ok: true, value: trimmed }
        : { ok: false, error: 'enum' };
    case 'string':
      return field.maxLength && trimmed.length > field.maxLength
        ? { ok: false, error: 'maxLength' }
        : { ok: true, value: trimmed };
    default:
      return { ok: true, value: trimmed };
  }
}

/**
 * Converte o formulário no corpo da requisição. Com `original`, é edição:
 * campos iguais ao que veio do servidor ficam de fora.
 */
export function fromFormValues(
  values: FormValues,
  fields: AdminField[],
  original: FormValues | null = null,
): { payload: Record<string, unknown>; errors: FormErrors } {
  const payload: Record<string, unknown> = {};
  const errors: FormErrors = {};
  for (const field of fields) {
    const text = values[field.name] ?? '';
    if (original && text.trim() === (original[field.name] ?? '').trim()) continue;
    // Na criação, campo opcional em branco simplesmente não vai.
    if (!original && text.trim() === '' && !field.required) continue;
    const result = convert(field, text);
    if (result.ok) payload[field.name] = result.value;
    else errors[field.name] = result.error;
  }
  return { payload, errors };
}

/** Erros de validação da API ([{field, message}]) indexados pelo campo. */
export function serverErrors(details: unknown): FormErrors {
  if (!Array.isArray(details)) return {};
  const errors: FormErrors = {};
  for (const item of details) {
    if (item && typeof item === 'object' && 'field' in item && 'message' in item) {
      errors[String(item.field)] = String(item.message);
    }
  }
  return errors;
}
