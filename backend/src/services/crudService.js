'use strict';

const { Op, ForeignKeyConstraintError, UniqueConstraintError } = require('sequelize');
const { z } = require('zod');

const AppError = require('../utils/AppError');

/**
 * CRUD genérico a partir dos models (B087).
 *
 * Cada recurso declara só QUAIS campos o admin pode escrever; o tipo, o
 * tamanho máximo, a obrigatoriedade e os valores de enum vêm do próprio
 * model do Sequelize. Assim a validação da API e o formulário do app nascem
 * da mesma fonte e não divergem quando uma coluna muda.
 */

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

/** Traduz o tipo do Sequelize para um tipo de campo de formulário. */
function fieldType(attribute) {
  const key = attribute.type?.key ?? attribute.type?.constructor?.key;
  switch (key) {
    case 'STRING':
    case 'CHAR':
      return 'string';
    case 'TEXT':
      return 'text';
    case 'INTEGER':
    case 'BIGINT':
    case 'SMALLINT':
      return 'integer';
    case 'DECIMAL':
    case 'FLOAT':
    case 'DOUBLE':
    case 'REAL':
      return 'decimal';
    case 'BOOLEAN':
      return 'boolean';
    case 'DATEONLY':
      return 'date';
    case 'DATE':
      return 'datetime';
    case 'UUID':
      return 'uuid';
    case 'ENUM':
      return 'enum';
    default:
      return 'string';
  }
}

/**
 * Descreve um campo do model. `override` permite restringir um enum (por
 * exemplo, o admin não marca uma partida como encerrada pelo CRUD: isso passa
 * pela correção de resultado, que reapura os palpites).
 */
function describeField(model, name, override = {}) {
  const attribute = model.rawAttributes[name];
  if (!attribute) throw new Error(`${model.name} não tem o atributo ${name}`);
  const type = fieldType(attribute);
  const field = {
    name,
    type,
    required: attribute.allowNull === false && attribute.defaultValue === undefined,
    nullable: attribute.allowNull !== false,
  };
  if (type === 'string' && attribute.type?.options?.length) {
    field.maxLength = attribute.type.options.length;
  }
  if (type === 'enum') field.values = [...(attribute.values ?? attribute.type.values)];
  return { ...field, ...override };
}

/** Schema zod de um campo descrito. */
function zodFor(field) {
  let schema;
  switch (field.type) {
    case 'string':
      schema = z.string().trim().min(1, 'Campo obrigatório');
      if (field.maxLength) schema = schema.max(field.maxLength, `Máximo de ${field.maxLength} caracteres`);
      break;
    case 'text':
      schema = z.string().trim().max(5000);
      break;
    case 'integer':
      schema = z.coerce.number().int('Precisa ser um número inteiro');
      if (field.min !== undefined) schema = schema.min(field.min);
      if (field.max !== undefined) schema = schema.max(field.max);
      break;
    case 'decimal':
      schema = z.coerce.number();
      if (field.min !== undefined) schema = schema.min(field.min);
      if (field.max !== undefined) schema = schema.max(field.max);
      break;
    case 'boolean':
      schema = z.boolean();
      break;
    case 'date':
      schema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data no formato AAAA-MM-DD');
      break;
    case 'datetime':
      schema = z.coerce.date({ message: 'Data e hora inválidas' });
      break;
    case 'uuid':
      schema = z.string().uuid('Identificador inválido');
      break;
    case 'enum':
      schema = z.enum(field.values, { message: `Use um de: ${field.values.join(', ')}` });
      break;
    default:
      schema = z.any();
  }
  return field.nullable ? schema.nullable() : schema;
}

/**
 * Monta o CRUD de um model.
 *
 * @param {object} options
 * @param {import('sequelize').ModelStatic<any>} options.model
 * @param {string} options.label           nome exibido no painel
 * @param {Array<string|{name: string}>} options.fields  campos editáveis
 * @param {string[]} [options.searchFields]  colunas buscadas pelo `q` (ILIKE)
 * @param {Array} [options.order]
 * @param {Array} [options.include]
 * @param {Record<string, string>} [options.references]  campo → recurso referenciado
 * @param {(data: object, existing: object|null) => void|Promise<void>} [options.validate]
 * @param {(record: object, before: object|null) => Promise<void>} [options.afterWrite]
 * @param {(record: object) => Promise<void>} [options.beforeDelete]
 * @param {(record: object) => string} [options.titleOf]
 */
function createCrud({
  model,
  label,
  fields,
  searchFields = [],
  order = [['createdAt', 'DESC']],
  include = [],
  references = {},
  validate,
  afterWrite,
  beforeDelete,
  titleOf = (record) => record.name ?? record.id,
}) {
  const described = fields.map((entry) =>
    typeof entry === 'string'
      ? describeField(model, entry)
      : describeField(model, entry.name, entry),
  );
  for (const field of described) {
    if (references[field.name]) field.reference = references[field.name];
  }

  const fullShape = Object.fromEntries(described.map((field) => [field.name, zodFor(field)]));
  const createSchema = z
    .object(
      Object.fromEntries(
        described.map((field) => [
          field.name,
          field.required ? fullShape[field.name] : fullShape[field.name].optional(),
        ]),
      ),
    )
    .strict();
  const updateSchema = z.object(fullShape).partial().strict();

  function parse(schema, data) {
    const result = schema.safeParse(data ?? {});
    if (!result.success) {
      throw AppError.unprocessable('Dados inválidos', {
        code: 'VALIDATION_ERROR',
        details: result.error.issues.map((issue) => ({
          field: issue.path.join('.') || '(corpo)',
          message: issue.message,
        })),
      });
    }
    return result.data;
  }

  function present(record) {
    const plain = record.get({ plain: true });
    return { ...plain, _title: titleOf(plain) };
  }

  /** Converte erros de banco previsíveis em respostas legíveis. */
  async function guard(operation) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ForeignKeyConstraintError) {
        throw AppError.conflict(
          'Este registro está em uso por outros dados ou referencia algo que não existe',
          { code: 'RESOURCE_IN_USE' },
        );
      }
      if (error instanceof UniqueConstraintError) {
        throw AppError.conflict('Já existe um registro com estes dados', { code: 'DUPLICATE' });
      }
      if (error?.name === 'SequelizeDatabaseError' && /check constraint/i.test(error.message)) {
        throw AppError.unprocessable('Os dados violam uma regra do banco', {
          code: 'CONSTRAINT_VIOLATION',
          details: [{ field: '(corpo)', message: error.message }],
        });
      }
      throw error;
    }
  }

  async function find(id) {
    const record = await model.findByPk(id, { include });
    if (!record) throw AppError.notFound(`${label}: registro não encontrado`);
    return record;
  }

  return {
    label,

    schema() {
      return { label, fields: described, searchable: searchFields.length > 0 };
    },

    async list({ q, page = 1, pageSize = DEFAULT_PAGE_SIZE } = {}) {
      const size = Math.min(Math.max(Number(pageSize) || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
      const current = Math.max(Number(page) || 1, 1);
      const where = {};
      if (q && searchFields.length) {
        where[Op.or] = searchFields.map((column) => ({ [column]: { [Op.iLike]: `%${q}%` } }));
      }
      const { rows, count } = await model.findAndCountAll({
        where,
        include,
        order,
        limit: size,
        offset: (current - 1) * size,
        distinct: true,
      });
      return { total: count, page: current, pageSize: size, items: rows.map(present) };
    },

    async get(id) {
      return present(await find(id));
    },

    async create(data) {
      const values = parse(createSchema, data);
      if (validate) await validate(values, null);
      const record = await guard(() => model.create(values));
      if (afterWrite) await afterWrite(record, null);
      return present(await find(record.id));
    },

    async update(id, data) {
      const values = parse(updateSchema, data);
      const record = await find(id);
      const before = record.get({ plain: true });
      if (validate) await validate({ ...before, ...values }, before);
      await guard(() => record.update(values));
      if (afterWrite) await afterWrite(record, before);
      return present(await find(id));
    },

    async remove(id) {
      const record = await find(id);
      if (beforeDelete) await beforeDelete(record);
      await guard(() => record.destroy());
      return { id, deleted: true };
    },
  };
}

module.exports = { createCrud, describeField, zodFor, fieldType };
