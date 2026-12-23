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

  it('enforces Charcoal & Crimson (Recommended) plus White, Orange, and Teal design tokens', () => {
    expect(whitePalette.background).toBe('#FFFFFF');
    expect(whitePalette.textPrimary).toBe('#111827');
    expect(lightPalette).toBe(whitePalette);

    expect(blackPalette.background).toBe('#151923');
    expect(blackPalette.backgroundSecondary).toBe('#1B2230');
    expect(blackPalette.surface).toBe('#222A38');
    expect(blackPalette.surfaceElevated).toBe('#293244');
    expect(blackPalette.accent).toBe('#DC3545');
    expect(blackPalette.accentBright).toBe('#F05A67');
    expect(blackPalette.accentSoft).toBe('#3A2029');
    expect(blackPalette.textPrimary).toBe('#F1F3F5');
    expect(blackPalette.textSecondary).toBe('#9AA4B2');
    expect(blackPalette.textMuted).toBe('#778397');
    expect(blackPalette.textDisabled).toBe('#626D7D');
    expect(blackPalette.border).toBe('#354052');
    expect(blackPalette.divider).toBe('#2B3443');
    expect(blackPalette.success).toBe('#2EAD78');
    expect(blackPalette.warning).toBe('#E6A23C');
    expect(blackPalette.danger).toBe('#E05252');
    expect(blackPalette.info).toBe('#4B9DE8');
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
