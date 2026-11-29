import { translations } from '../../src/core/i18n/translations';

type Tree = { [key: string]: string | Tree };

/** Caminhos de todas as folhas, ignorando as formas de plural (one/other). */
function leaves(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'object' ? leaves(value, path) : [path];
  });
}

describe('traduções (RF75)', () => {
  it('português e inglês têm as mesmas chaves', () => {
    const pt = new Set(leaves(translations['pt-BR'] as Tree));
    const en = new Set(leaves(translations.en as Tree));
    expect([...pt].filter((key) => !en.has(key))).toEqual([]);
    expect([...en].filter((key) => !pt.has(key))).toEqual([]);
  });
});
