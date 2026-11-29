'use strict';

const { DataTypes, Sequelize } = require('sequelize');

const { describeField, zodFor } = require('../../src/services/crudService');
const { escapeField, toCsv, HEADER } = require('../../src/services/exportService');

// Model só definido, sem conexão: o CRUD lê os metadados das colunas.
const sequelize = new Sequelize('postgres://ninguem@localhost/nada', { logging: false });
const Exemplo = sequelize.define('Exemplo', {
  nome: { type: DataTypes.STRING(10), allowNull: false },
  apelido: { type: DataTypes.STRING(5), allowNull: true },
  gols: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  situacao: { type: DataTypes.ENUM('a', 'b', 'c'), allowNull: false },
  inicio: { type: DataTypes.DATE, allowNull: false },
  ligaId: { type: DataTypes.UUID, allowNull: true },
});

describe('crudService: campos lidos do model (B087)', () => {
  it('traduz tipo, tamanho, obrigatoriedade e enum', () => {
    expect(describeField(Exemplo, 'nome')).toMatchObject({
      type: 'string',
      required: true,
      nullable: false,
      maxLength: 10,
    });
    // Com valor padrão no model, o campo deixa de ser obrigatório na criação.
    expect(describeField(Exemplo, 'gols')).toMatchObject({ type: 'integer', required: false });
    expect(describeField(Exemplo, 'situacao').values).toEqual(['a', 'b', 'c']);
    expect(describeField(Exemplo, 'inicio').type).toBe('datetime');
    expect(describeField(Exemplo, 'ligaId')).toMatchObject({ type: 'uuid', nullable: true });
  });

  it('a restrição do recurso pode estreitar o enum do model', () => {
    expect(describeField(Exemplo, 'situacao', { values: ['a'] }).values).toEqual(['a']);
  });

  it('o schema zod aplica as mesmas regras', () => {
    const nome = zodFor(describeField(Exemplo, 'nome'));
    expect(nome.safeParse('Flamengo').success).toBe(true);
    expect(nome.safeParse('x'.repeat(11)).success).toBe(false);
    expect(nome.safeParse(null).success).toBe(false);

    const apelido = zodFor(describeField(Exemplo, 'apelido'));
    expect(apelido.safeParse(null).success).toBe(true);

    const gols = zodFor({ ...describeField(Exemplo, 'gols'), min: 0 });
    expect(gols.safeParse('3').data).toBe(3);
    expect(gols.safeParse(-1).success).toBe(false);
    expect(gols.safeParse(1.5).success).toBe(false);

    expect(zodFor(describeField(Exemplo, 'situacao')).safeParse('z').success).toBe(false);
    expect(zodFor(describeField(Exemplo, 'ligaId')).safeParse('nao-e-uuid').success).toBe(false);
  });

  it('atributo inexistente é erro de programação, não de usuário', () => {
    expect(() => describeField(Exemplo, 'naoExiste')).toThrow(/não tem o atributo/);
  });
});

describe('exportService: CSV (RF17)', () => {
  it('escapa aspas, separador e quebra de linha pela RFC 4180', () => {
    expect(escapeField('simples')).toBe('simples');
    expect(escapeField('a;b')).toBe('"a;b"');
    expect(escapeField('disse "oi"')).toBe('"disse ""oi"""');
    expect(escapeField('linha\nnova')).toBe('"linha\nnova"');
    expect(escapeField(null)).toBe('');
    expect(escapeField(0)).toBe('0');
  });

  it('neutraliza texto que viraria fórmula na planilha', () => {
    for (const perigoso of ['=1+1', '+SOMA(A1)', '-2', '@cmd']) {
      expect(escapeField(perigoso).startsWith("'")).toBe(true);
    }
  });

  it('abre com BOM e usa CRLF', () => {
    const csv = toCsv([['2026-01-01', 'Liga']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')[0]).toBe(HEADER.join(';'));
  });
});
