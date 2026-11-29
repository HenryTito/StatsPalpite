import { activeRouteName, ScreenTimeAccumulator } from '../../src/modules/telemetry/screenTime';

describe('tempo por tela, anônimo (RF64)', () => {
  it('soma tempo e visitas por tela e ignora troca de passagem', () => {
    let agora = 0;
    const acumulador = new ScreenTimeAccumulator(() => agora);
    acumulador.focus('Home');
    agora += 30_000;
    acumulador.focus('DetalhePartida');
    agora += 400; // menos de 1 s: passagem
    acumulador.focus('Home');
    agora += 10_000;
    acumulador.focus(null);
    expect(acumulador.drain()).toEqual([{ screen: 'Home', seconds: 40, visits: 2 }]);
  });

  it('limita uma visita esquecida aberta a 30 minutos', () => {
    let agora = 0;
    const acumulador = new ScreenTimeAccumulator(() => agora);
    acumulador.focus('Ranking');
    agora += 5 * 3600_000;
    expect(acumulador.drain()).toEqual([{ screen: 'Ranking', seconds: 1800, visits: 1 }]);
  });

  it('drenar não perde nem duplica o tempo da tela aberta; falha devolve ao total', () => {
    let agora = 0;
    const acumulador = new ScreenTimeAccumulator(() => agora);
    acumulador.focus('Home');
    agora += 5_000;
    const primeiro = acumulador.drain();
    agora += 7_000;
    acumulador.focus(null);
    acumulador.restore(primeiro);
    expect(acumulador.drain()).toEqual([{ screen: 'Home', seconds: 12, visits: 2 }]);
  });

  it('acha a rota mais interna do estado da navegação', () => {
    const estado = {
      index: 0,
      routes: [
        {
          name: 'Tabs',
          state: { index: 2, routes: [{ name: 'Home' }, { name: 'X' }, { name: 'Ranking' }] },
        },
      ],
    };
    expect(activeRouteName(estado)).toBe('Ranking');
    expect(activeRouteName(undefined)).toBeNull();
  });
});
