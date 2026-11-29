#!/usr/bin/env node
'use strict';

/**
 * Gera o catálogo de endpoints (RNF10) lendo o router do Express em vez de
 * manter uma lista à mão — que desatualiza na primeira rota nova.
 *
 * Para cada rota: método, caminho, acesso (pública, autenticada, admin) e os
 * campos validados pelo zod em params, query e body. Os middlewares
 * `validate()` e `requireRole()` se marcam com metadados que este script lê.
 *
 * Uso: npm run docs:endpoints   (escreve backend/docs/endpoints.md)
 *      node scripts/generate-endpoints.js --check   (falha se estiver velho)
 */

const fs = require('fs');
const path = require('path');

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
// O catálogo não precisa de banco: os models só são definidos, não conectam.
const routes = require('../src/routes');

const PREFIX = '/api/v1';
const OUTPUT = path.join(__dirname, '..', 'docs', 'endpoints.md');

/** Tira os invólucros do zod (opcional, nulo, default, transformações). */
function unwrap(schema) {
  let current = schema;
  let optional = false;
  let nullable = false;
  for (let depth = 0; depth < 10 && current?._def; depth += 1) {
    const type = current._def.typeName;
    if (type === 'ZodOptional' || type === 'ZodDefault') {
      optional = true;
      current = current._def.innerType;
    } else if (type === 'ZodNullable') {
      nullable = true;
      current = current._def.innerType;
    } else if (type === 'ZodEffects') {
      current = current._def.schema;
    } else if (type === 'ZodPipeline') {
      current = current._def.out;
    } else {
      break;
    }
  }
  return { schema: current, optional, nullable };
}

function describeType(schema) {
  const { schema: inner } = unwrap(schema);
  const type = inner?._def?.typeName;
  switch (type) {
    case 'ZodString':
      return inner._def.checks?.some((check) => check.kind === 'uuid') ? 'uuid' : 'texto';
    case 'ZodNumber':
      return inner._def.checks?.some((check) => check.kind === 'int') ? 'inteiro' : 'número';
    case 'ZodBoolean':
      return 'booleano';
    case 'ZodDate':
      return 'data';
    case 'ZodEnum':
      return inner._def.values.map((value) => `\`${value}\``).join(' \\| ');
    case 'ZodArray':
      return `lista de ${describeType(inner._def.type)}`;
    case 'ZodObject':
      return 'objeto';
    case 'ZodUnion':
      return inner._def.options.map(describeType).join(' ou ');
    default:
      return 'valor';
  }
}

function describeObject(schema) {
  if (!schema) return [];
  const { schema: inner } = unwrap(schema);
  if (inner?._def?.typeName !== 'ZodObject') return [];
  const shape = typeof inner._def.shape === 'function' ? inner._def.shape() : inner.shape;
  return Object.entries(shape).map(([name, field]) => {
    const { optional, nullable } = unwrap(field);
    return `${name}${optional ? '?' : ''}: ${describeType(field)}${nullable ? ' (pode ser nulo)' : ''}`;
  });
}

/** Percorre o router, inclusive os sub-routers montados com router.use(). */
function collect(stack, found = []) {
  for (const layer of stack) {
    if (layer.route) {
      const handlers = layer.route.stack.map((item) => item.handle);
      const names = handlers.map((handler) => handler.name);
      const roles = handlers.find((handler) => handler.roles)?.roles ?? null;
      const schemas = handlers.find((handler) => handler.schemas)?.schemas ?? {};
      let access = 'pública';
      if (names.includes('optionalAuthenticate')) access = 'opcional';
      if (names.includes('authenticate')) access = 'autenticada';
      if (roles) access = roles.join(', ');
      for (const method of Object.keys(layer.route.methods)) {
        found.push({
          method: method.toUpperCase(),
          path: `${PREFIX}${layer.route.path}`,
          access,
          params: describeObject(schemas.params),
          query: describeObject(schemas.query),
          body: describeObject(schemas.body),
        });
      }
    } else if (layer.handle?.stack) {
      collect(layer.handle.stack, found);
    }
  }
  return found;
}

function render(endpoints) {
  const groups = new Map();
  for (const endpoint of endpoints) {
    const section = endpoint.path.replace(PREFIX, '').split('/')[1] || 'raiz';
    if (!groups.has(section)) groups.set(section, []);
    groups.get(section).push(endpoint);
  }

  const lines = [
    '# Catálogo de endpoints',
    '',
    '> Gerado por `npm run docs:endpoints` a partir do router do Express.',
    '> Não edite à mão: rode o script de novo depois de mudar uma rota.',
    '',
    `Total: **${endpoints.length} endpoints**. Acesso: *pública* (sem token), *opcional*`,
    '(token melhora a resposta), *autenticada* (Bearer obrigatório) ou o papel exigido.',
    'Campos com `?` são opcionais. Detalhes de regra e exemplos ficam em `api.md`.',
    '',
  ];

  for (const [section, items] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`## /${section}`, '', '| Método | Caminho | Acesso | Entrada |', '|---|---|---|---|');
    for (const item of items) {
      const input = [
        item.params.length ? `**params** ${item.params.join(', ')}` : '',
        item.query.length ? `**query** ${item.query.join(', ')}` : '',
        item.body.length ? `**body** ${item.body.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('<br>');
      lines.push(`| ${item.method} | \`${item.path}\` | ${item.access} | ${input || '—'} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

const content = render(collect(routes.stack));

if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8') : '';
  if (current !== content) {
    console.error('docs/endpoints.md está desatualizado: rode npm run docs:endpoints');
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.log('docs/endpoints.md em dia');
} else {
  fs.writeFileSync(OUTPUT, content);
  // eslint-disable-next-line no-console
  console.log(`docs/endpoints.md: ${content.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Método')).length} endpoints`);
}
process.exit(0);
