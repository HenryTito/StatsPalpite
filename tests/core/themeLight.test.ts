import {
  applyColorScheme,
  colors,
  currentColorScheme,
  darkColors,
  lightColors,
} from '../../src/core/theme';
import { resolveScheme } from '../../src/core/theme/preference';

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

describe('tema claro (RF26)', () => {
  afterEach(() => applyColorScheme('dark'));

  it('tem exatamente os mesmos papéis do tema escuro', () => {
    expect(Object.keys(lightColors).sort()).toEqual(Object.keys(darkColors).sort());
  });

  it('respeita AA nos pares de texto sobre fundo claro', () => {
    const texto: [string, string][] = [
      [lightColors.ink, lightColors.sur],
      [lightColors.ink2, lightColors.sur],
      [lightColors.ink3, lightColors.bg],
      [lightColors.ink3, lightColors.sur2],
      [lightColors.acc, lightColors.sur],
      [lightColors.acc, lightColors.sur2],
      [lightColors.acc, lightColors.accBg],
      [lightColors.onAcc, lightColors.accStrong],
      [lightColors.ok, lightColors.sur2],
      [lightColors.ok, lightColors.okBg],
      [lightColors.warn, lightColors.warnBg],
      [lightColors.dan, lightColors.sur],
      [lightColors.dan, lightColors.danBg],
      [lightColors.onAcc, lightColors.danStrong],
      [lightColors.admin, lightColors.adminBg],
    ];
    texto.forEach(([fg, bg]) => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
    // Título grande da faixa laranja: AA para texto grande pede 3:1.
    expect(contrast(lightColors.onBrand, lightColors.brand)).toBeGreaterThanOrEqual(3);
  });

  it('aplicar o esquema troca a paleta em uso no mesmo objeto', () => {
    const referencia = colors;
    applyColorScheme('light');
    expect(colors).toBe(referencia);
    expect(colors.sur).toBe(lightColors.sur);
    expect(currentColorScheme()).toBe('light');
    applyColorScheme('dark');
    expect(colors.sur).toBe(darkColors.sur);
  });

  it('"sistema" segue o aparelho e cai no escuro sem informação', () => {
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
  });
});
