import { colors, radius, spacing } from '../../src/core/theme';

/** Converte #RRGGBB em luminância relativa (WCAG 2.1). */
function luminance(hex: string): number {
  const linear = (index: number) => {
    const c = parseInt(hex.slice(index, index + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Guarda os tokens contra alteracoes acidentais fora do design. */
describe('tokens de tema', () => {
  it('mantem a paleta Cartola: laranja de assinatura sobre grafite', () => {
    expect(colors.sur).toBe('#161616');
    expect(colors.acc).toBe('#FF6B00');
    expect(colors.brand).toBe('#E35A00');
    expect(colors.ok).toBe('#00A859');
    expect(colors.ink).toBe('#F5F5F5');
  });

  it('declara os tokens do campo da escalação', () => {
    expect(colors.field).toBe('#2E9E4F');
    expect(colors.fieldStripe).toBe('#36A757');
    expect(colors.fieldLine).toBe('#E8F5EC');
  });

  it('respeita o contraste minimo dos pares de uso', () => {
    // Texto normal: AA pede 4,5:1.
    expect(contrast(colors.onAcc, colors.accStrong)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.acc, colors.sur)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.ok, colors.sur)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.ink, colors.sur)).toBeGreaterThanOrEqual(4.5);
    // Titulo da faixa (20pt, semibold) e texto grande: AA pede 3:1.
    expect(contrast(colors.onBrand, colors.brand)).toBeGreaterThanOrEqual(3);
  });

  it('expoe a escala de espacamento em multiplos de 4', () => {
    Object.values(spacing).forEach((value) => {
      expect(value % 4).toBe(0);
    });
  });

  it('usa raio de 12 como padrao dos controles', () => {
    expect(radius.lg).toBe(12);
  });
});
