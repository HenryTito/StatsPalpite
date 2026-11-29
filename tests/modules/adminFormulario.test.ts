import type { AdminField } from '../../src/core/api/types';
import {
  formatDateTime,
  fromFormValues,
  parseDateTime,
  serverErrors,
  toFormValues,
} from '../../src/modules/admin/formulario';

const fields: AdminField[] = [
  { name: 'name', type: 'string', required: true, nullable: false, maxLength: 10 },
  { name: 'season', type: 'integer', required: true, nullable: false, min: 1900, max: 2100 },
  { name: 'logoUrl', type: 'string', required: false, nullable: true },
  {
    name: 'status',
    type: 'enum',
    required: false,
    nullable: false,
    values: ['scheduled', 'cancelled'],
  },
  { name: 'kickoffAt', type: 'datetime', required: false, nullable: false },
];

describe('formulário genérico do admin (B087)', () => {
  it('na criação, converte tipos e omite opcional em branco', () => {
    const { payload, errors } = fromFormValues(
      { name: ' Copa ', season: '2026', logoUrl: '', status: 'scheduled', kickoffAt: '' },
      fields,
    );
    expect(errors).toEqual({});
    expect(payload).toEqual({ name: 'Copa', season: 2026, status: 'scheduled' });
  });

  it('acusa obrigatório, inteiro, faixa, tamanho e enum', () => {
    const { errors } = fromFormValues(
      { name: '', season: '20.5', logoUrl: '', status: 'finished', kickoffAt: 'amanhã' },
      fields,
    );
    expect(errors).toEqual({
      name: 'required',
      season: 'integer',
      status: 'enum',
      kickoffAt: 'datetime',
    });
    expect(fromFormValues({ name: 'x'.repeat(11), season: '1800' }, fields).errors).toMatchObject({
      name: 'maxLength',
      season: 'min',
    });
  });

  it('na edição, manda só o que mudou e permite limpar campo anulável', () => {
    const original = toFormValues(
      { name: 'Copa', season: 2026, logoUrl: 'http://x', status: 'scheduled', kickoffAt: null },
      fields,
    );
    const { payload, errors } = fromFormValues(
      { ...original, season: '2027', logoUrl: '' },
      fields,
      original,
    );
    expect(errors).toEqual({});
    expect(payload).toEqual({ season: 2027, logoUrl: null });
  });

  it('data e hora vão e voltam no fuso do aparelho e recusam dia inexistente', () => {
    const iso = parseDateTime('2026-12-05 20:30');
    expect(iso).not.toBeNull();
    expect(formatDateTime(iso!)).toBe('2026-12-05 20:30');
    expect(parseDateTime('2026-02-31 10:00')).toBeNull();
    expect(parseDateTime('2026-12-05 25:00')).toBeNull();
  });

  it('indexa os erros da API pelo campo', () => {
    expect(serverErrors([{ field: 'name', message: 'Campo obrigatório' }])).toEqual({
      name: 'Campo obrigatório',
    });
    expect(serverErrors(null)).toEqual({});
  });
});
