import en from '../src/i18n/en.json';
import ta from '../src/i18n/ta.json';
import {
  blackPalette,
  darkPalette,
  lightPalette,
  orangePalette,
  tealPalette,
  whitePalette,
} from '../src/theme/tokens';
import { pickLocalized } from '../src/i18n';

describe('Selva Education Centre Mobile Foundation', () => {
  it('provides matching top-level and nested translation keys for English and Tamil', () => {
    const enKeys = Object.keys(en).sort();
    const taKeys = Object.keys(ta).sort();
    expect(enKeys).toEqual(taKeys);

    for (const section of enKeys as Array<keyof typeof en>) {
      expect(Object.keys(en[section]).sort()).toEqual(Object.keys(ta[section]).sort());
    }
  });

  it('picks localized strings with clean fallback', () => {
    expect(pickLocalized('TA', 'Mathematics', 'கணிதம்')).toBe('கணிதம்');
    expect(pickLocalized('EN', 'Mathematics', 'கணிதம்')).toBe('Mathematics');
    expect(pickLocalized('TA', 'Mathematics', null)).toBe('Mathematics');
  });

  it('enforces White, Black, Orange, and Teal (Recommended) design tokens', () => {
    expect(whitePalette.background).toBe('#FFFFFF');
    expect(whitePalette.textPrimary).toBe('#111827');
    expect(lightPalette).toBe(whitePalette);

    expect(blackPalette.background).toBe('#111827');
    expect(blackPalette.textPrimary).toBe('#F9FAFB');
    expect(darkPalette).toBe(blackPalette);

    expect(orangePalette.background).toBe('#FFF7ED');
    expect(orangePalette.accent).toBe('#F97316');

    expect(tealPalette.background).toBe('#F2FBF9');
    expect(tealPalette.accent).toBe('#0D9488');

    for (const palette of [whitePalette, blackPalette, orangePalette, tealPalette]) {
      expect(palette.surfaceGlass).toBeTruthy();
      expect(palette.fluidHighlight).toBeTruthy();
      expect(palette.orbHighlight).toBeTruthy();
      expect(palette.orbBody).toBeTruthy();
      expect(palette.orbRim).toBeTruthy();

      for (const hero of [palette.mathHero, palette.scienceHero]) {
        expect(hero.gradStart).toBeTruthy();
        expect(hero.gradMid).toBeTruthy();
        expect(hero.gradEnd).toBeTruthy();
        expect(hero.spotlight).toBeTruthy();
        expect(hero.textColor).toBeTruthy();
      }
    }

    expect(tealPalette.mathHero.gradEnd).toBe('#0D9488');
    expect(tealPalette.mathHero.gradEnd).not.toBe('#F97316');
    expect(tealPalette.scienceHero.gradEnd).toBe('#0891B2');
    expect(tealPalette.scienceHero.gradEnd).not.toBe('#7C3AED');
  });
});
