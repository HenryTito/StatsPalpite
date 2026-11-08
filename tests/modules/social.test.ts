import {
  alternarCurtida,
  alternarReacao,
  juntarFeed,
  substituir,
} from '../../src/modules/social/domain/feed';

const base = { likes: 2, likedByMe: false, reactions: { '🔥': 1 }, myReactions: [] as string[] };

describe('curtida otimista (RF46)', () => {
  it('curte e descurte', () => {
    const curtido = alternarCurtida(base);
    expect(curtido).toMatchObject({ likes: 3, likedByMe: true });
    expect(alternarCurtida(curtido)).toMatchObject({ likes: 2, likedByMe: false });
  });

  it('nunca fica negativa', () => {
    expect(alternarCurtida({ ...base, likes: 0, likedByMe: true }).likes).toBe(0);
  });
});

describe('reação otimista (RF65)', () => {
  it('soma a reação e marca como minha', () => {
    const reagido = alternarReacao(base, '🔥');
    expect(reagido.reactions['🔥']).toBe(2);
    expect(reagido.myReactions).toEqual(['🔥']);
  });

  it('o mesmo emoji de novo desfaz e some do contador ao zerar', () => {
    const uma = alternarReacao({ ...base, reactions: {} }, '😂');
    const desfeita = alternarReacao(uma, '😂');
    expect(desfeita.reactions).toEqual({});
    expect(desfeita.myReactions).toEqual([]);
  });
});

describe('feed (RF13)', () => {
  const item = (id: string, createdAt: string) => ({ id, createdAt });

  it('junta páginas sem repetir e do mais recente para o mais antigo', () => {
    const atual = [item('b', '2026-11-08T10:00:00Z'), item('a', '2026-11-08T09:00:00Z')];
    const nova = [item('a', '2026-11-08T09:00:00Z'), item('c', '2026-11-08T11:00:00Z')];
    expect(juntarFeed(atual, nova).map((entrada) => entrada.id)).toEqual(['c', 'b', 'a']);
  });

  it('substitui só o item do id', () => {
    const lista = [
      { id: 'a', v: 1 },
      { id: 'b', v: 1 },
    ];
    expect(substituir(lista, { id: 'b', v: 2 })).toEqual([
      { id: 'a', v: 1 },
      { id: 'b', v: 2 },
    ]);
  });
});
