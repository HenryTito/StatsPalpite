/**
 * Código de convite (RF23): 8 caracteres de um alfabeto sem 0/O e 1/I.
 * A normalização espelha a do backend: aceita minúsculas, espaços e hífen.
 */
export const ALFABETO_CONVITE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizarCodigo(codigo: string): string {
  return codigo.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** "ABCD2345" → "ABCD-2345", para ler em voz alta e copiar sem erro. */
export function formatarCodigo(codigo: string): string {
  const limpo = normalizarCodigo(codigo);
  return limpo.length === 8 ? `${limpo.slice(0, 4)}-${limpo.slice(4)}` : limpo;
}

export function codigoValido(codigo: string): boolean {
  const limpo = normalizarCodigo(codigo);
  return limpo.length === 8 && [...limpo].every((letra) => ALFABETO_CONVITE.includes(letra));
}
