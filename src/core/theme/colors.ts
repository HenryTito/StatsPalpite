/**
 * Tokens de cor do StatsPalpite (tema dark), com identidade inspirada no
 * Cartola FC: laranja de assinatura, superfícies grafite neutras e o verde
 * do gramado para o que é positivo e para o campo da escalação.
 *
 * Contraste (WCAG) conferido para cada par de uso:
 *  - acc sobre sur:          6,3:1  (texto e ícone de destaque)
 *  - onAcc sobre accStrong:  4,6:1  (rótulo de botão, AA para texto normal)
 *  - onAcc sobre brand:      3,7:1  (título de 20pt da faixa, AA para texto grande)
 *  - ok sobre sur:           5,8:1
 */
export const colors = {
  /** Fundo da aplicacao, fora da superficie das telas. */
  bg: '#0D0D0D',
  /** Superficie primaria das telas. */
  sur: '#161616',
  /** Superficie elevada: cards, inputs, chips. */
  sur2: '#212121',

  /** Texto primario. */
  ink: '#F5F5F5',
  /** Texto secundario. */
  ink2: '#A6A6A6',
  /** Texto terciario e icones inativos. */
  ink3: '#787878',

  /** Cor de acento: o laranja de assinatura, para texto e ícone sobre o escuro. */
  acc: '#FF6B00',
  /** Acento preenchido com texto branco por cima (botões, switch). */
  accStrong: '#C94F00',
  /** Fundo tonal do acento. */
  accBg: '#2E1A0B',
  /** Borda tonal do acento. */
  accLine: '#6B3510',

  /** Faixa laranja do cabeçalho das telas raiz. */
  brand: '#E35A00',
  /** Texto e ícone sobre a faixa laranja. */
  onBrand: '#FFFFFF',

  /** Positivo: acerto, pontos ganhos, partida aberta. Verde do gramado. */
  ok: '#00A859',
  okBg: '#0F2A1C',

  /** Aviso. */
  warn: '#F2B233',
  warnBg: '#33280F',

  /** Erro / perigo. */
  dan: '#E87A72',
  danBg: '#341D1B',
  /** Acao destrutiva preenchida (botao "Salvar e recalcular"). */
  danStrong: '#A8433C',

  /** Selo de papel administrativo. */
  admin: '#A99BE8',
  adminBg: '#241F3D',

  /** Texto sobre superficies preenchidas de acento. */
  onAcc: '#FFFFFF',

  /** Gramado do campo da escalação. */
  field: '#2E9E4F',
  /** Faixa alternada, mais clara, do gramado. */
  fieldStripe: '#36A757',
  /** Linhas de marcação do campo. */
  fieldLine: '#E8F5EC',
  /** Fundo do chip de posição sobre o gramado (10pt branco: 7,8:1). */
  fieldChip: '#1B5E2F',

  /** Borda padrao. */
  bd: '#2B2B2B',
  /** Borda de maior contraste. */
  bd2: '#3D3D3D',
} as const;

export type ColorToken = keyof typeof colors;
