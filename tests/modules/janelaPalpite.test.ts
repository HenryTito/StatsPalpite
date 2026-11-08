import { janelaPalpite } from '../../src/modules/palpites/domain/janelaPalpite';

const agora = new Date('2026-10-02T12:00:00Z');
const futuro = '2026-10-02T20:00:00Z';
const passado = '2026-10-02T10:00:00Z';

/** Mesma regra do backend: só partida agendada e com início no futuro. */
describe('janelaPalpite', () => {
  it('aceita palpite em partida agendada ou adiada com início no futuro', () => {
    expect(janelaPalpite({ status: 'scheduled', kickoffAt: futuro }, agora)).toBe('aberta');
    expect(janelaPalpite({ status: 'postponed', kickoffAt: futuro }, agora)).toBe('aberta');
  });

  it('trata como em andamento a partida ao vivo', () => {
    expect(janelaPalpite({ status: 'live', kickoffAt: passado }, agora)).toBe('em-andamento');
  });

  it('fecha a partida agendada cujo horário já passou, mesmo sem a fonte atualizar', () => {
    expect(janelaPalpite({ status: 'scheduled', kickoffAt: passado }, agora)).toBe('em-andamento');
  });

  it('trata como encerrada a partida terminada ou cancelada', () => {
    expect(janelaPalpite({ status: 'finished', kickoffAt: passado }, agora)).toBe('encerrada');
    expect(janelaPalpite({ status: 'cancelled', kickoffAt: futuro }, agora)).toBe('encerrada');
  });
});
