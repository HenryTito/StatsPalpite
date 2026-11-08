import { formatarVariacao, juntarPaginas, temMais } from '../../src/modules/ranking/domain/ranking';

const entrada = (userId: string, position: number) => ({
  userId,
  position,
  username: userId,
  points: 100 - position,
});

describe('paginação do ranking (RF10)', () => {
  it('junta páginas em ordem de posição, sem repetir usuário', () => {
    const lista = juntarPaginas(
      [entrada('a', 1), entrada('b', 2)],
      [entrada('b', 3), entrada('c', 2)],
    );
    expect(lista.map((item) => item.userId)).toEqual(['a', 'c', 'b']);
    // Fica a versão mais nova do usuário repetido.
    expect(lista.find((item) => item.userId === 'b')?.position).toBe(3);
  });

  it('sabe quando acabou', () => {
    expect(temMais(50, 120)).toBe(true);
    expect(temMais(120, 120)).toBe(false);
  });
});

describe('variação de posição (RF84)', () => {
  it('positivo é subir', () => {
    expect(formatarVariacao(3)).toEqual({ direcao: 'subiu', rotulo: '+3' });
    expect(formatarVariacao(-2)).toEqual({ direcao: 'caiu', rotulo: '-2' });
    expect(formatarVariacao(0)).toEqual({ direcao: 'manteve', rotulo: '0' });
  });
});
