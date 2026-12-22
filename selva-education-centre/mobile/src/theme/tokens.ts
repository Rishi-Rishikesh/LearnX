export type ResolvedThemeName = 'white' | 'black' | 'orange' | 'teal';

export interface SubjectCardTheme {
  gradStart: string;
  gradMid: string;
  gradEnd: string;
  spotlight: string;
  spotlightOpacity: string;
  borderColor: string;
  specularColor: string;
  meshStroke: string;
  textColor: string;
  subtextColor: string;
  iconBg: string;
  iconBorder: string;
  iconColor: string;
  tagBg: string;
  tagText: string;
  ctaBg: string;
  ctaIcon: string;
}

export interface ThemePalette {
  name: ResolvedThemeName;
  mode: 'light' | 'dark';
  background: string;
  gradientStart: string;
  gradientMid: string;
  gradientEnd: string;
  surface: string;
  surfaceGlass: string;
  surfaceElevated: string;
  surfaceMuted: string;
  textPrimary: string;
  textSecondary: string;
  textInverse: string;
  border: string;
  borderStrong: string;
  accent: string;
  accentDeep: string;
  accentBright: string;
  accentPressed: string;
  accentText: string;
  accentSoft: string;
  brandOrange: string;
  brandTeal: string;
  brandPurple: string;
  activeNavTint: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  badgeBg: string;
  badgeText: string;
  motionStroke: string;
  wavePrimary: string;
  waveSecondary: string;
  waveTertiary: string;
  fluidHighlight: string;
  fluidGlow: string;
  orbHighlight: string;
  orbBody: string;
  orbRim: string;
  particleColor: string;
  mathHero: SubjectCardTheme;
  scienceHero: SubjectCardTheme;
}

/**
 * 1. White Theme — Crisp light canvas with soft silver-pearl 3D fluid ribbons & monochrome Bento cards.
 */
export const whitePalette: ThemePalette = {
  name: 'white',
  mode: 'light',
  background: '#FFFFFF',
  gradientStart: '#FFFFFF',
  gradientMid: '#F8FAFC',
  gradientEnd: '#EEF2F6',
  surface: '#F8FAFC',
  surfaceGlass: 'rgba(255, 255, 255, 0.88)',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  textPrimary: '#111827',
  textSecondary: '#4B5563',
  textInverse: '#FFFFFF',
  border: '#E5E7EB',
  borderStrong: '#111827',
  accent: '#111827',
  accentDeep: '#0B0F14',
  accentBright: '#475569',
  accentPressed: '#1F2937',
  accentText: '#FFFFFF',
  accentSoft: '#F1F5F9',
  brandOrange: '#F97316',
  brandTeal: '#0D9488',
  brandPurple: '#7C3AED',
  activeNavTint: '#111827',
  success: '#15803D',
  successBg: '#F0FDF4',
  warning: '#B45309',
  warningBg: '#FFFBEB',
  danger: '#B91C1C',
  dangerBg: '#FEF2F2',
  badgeBg: '#111827',
  badgeText: '#FFFFFF',
  motionStroke: 'rgba(148, 163, 184, 0.35)',
  wavePrimary: 'rgba(203, 213, 225, 0.42)',
  waveSecondary: 'rgba(226, 232, 240, 0.55)',
  waveTertiary: 'rgba(148, 163, 184, 0.22)',
  fluidHighlight: 'rgba(255, 255, 255, 0.90)',
  fluidGlow: 'rgba(203, 213, 225, 0.35)',
  orbHighlight: 'rgba(255, 255, 255, 0.95)',
  orbBody: 'rgba(226, 232, 240, 0.45)',
  orbRim: 'rgba(148, 163, 184, 0.35)',
  particleColor: 'rgba(100, 116, 139, 0.32)',
  mathHero: {
    gradStart: '#0F172A',
    gradMid: '#1E293B',
    gradEnd: '#334155',
    spotlight: '#94A3B8',
    spotlightOpacity: '0.28',
    borderColor: '#1E293B',
    specularColor: 'rgba(255, 255, 255, 0.30)',
    meshStroke: 'rgba(226, 232, 240, 0.16)',
    textColor: '#FFFFFF',
    subtextColor: 'rgba(241, 245, 249, 0.84)',
    iconBg: 'rgba(255, 255, 255, 0.14)',
    iconBorder: 'rgba(255, 255, 255, 0.26)',
    iconColor: '#FFFFFF',
    tagBg: 'rgba(255, 255, 255, 0.14)',
    tagText: '#E2E8F0',
    ctaBg: '#FFFFFF',
    ctaIcon: '#0F172A',
  },
  scienceHero: {
    gradStart: '#FFFFFF',
    gradMid: '#F8FAFC',
    gradEnd: '#E2E8F0',
    spotlight: '#94A3B8',
    spotlightOpacity: '0.24',
    borderColor: '#CBD5E1',
    specularColor: 'rgba(255, 255, 255, 0.95)',
    meshStroke: 'rgba(15, 23, 42, 0.09)',
    textColor: '#0F172A',
    subtextColor: '#475569',
    iconBg: '#0F172A',
    iconBorder: '#1E293B',
    iconColor: '#FFFFFF',
    tagBg: '#E2E8F0',
    tagText: '#1E293B',
    ctaBg: '#0F172A',
    ctaIcon: '#FFFFFF',
  },
};

/**
 * 2. Black Theme — Deep obsidian dark mode with spotlight Bento glass cards.
 */
export const blackPalette: ThemePalette = {
  name: 'black',
  mode: 'dark',
  background: '#111827',
  gradientStart: '#0B0F17',
  gradientMid: '#111827',
  gradientEnd: '#1F2937',
  surface: '#1A2232',
  surfaceGlass: 'rgba(26, 34, 50, 0.84)',
  surfaceElevated: '#1F2937',
  surfaceMuted: '#2B3648',
  textPrimary: '#F9FAFB',
  textSecondary: '#9CA3AF',
  textInverse: '#111827',
  border: '#374151',
  borderStrong: '#F97316',
  accent: '#F97316',
  accentDeep: '#C2410C',
  accentBright: '#FBBF24',
  accentPressed: '#EA580C',
  accentText: '#FFFFFF',
  accentSoft: '#2A221B',
  brandOrange: '#F97316',
  brandTeal: '#0D9488',
  brandPurple: '#8B5CF6',
  activeNavTint: '#F97316',
  success: '#4ADE80',
  successBg: '#0D2618',
  warning: '#FBBF24',
  warningBg: '#2A2008',
  danger: '#F87171',
  dangerBg: '#2B1212',
  badgeBg: '#F97316',
  badgeText: '#FFFFFF',
  motionStroke: 'rgba(251, 191, 36, 0.32)',
  wavePrimary: 'rgba(249, 115, 22, 0.22)',
  waveSecondary: 'rgba(251, 191, 36, 0.16)',
  waveTertiary: 'rgba(55, 65, 81, 0.45)',
  fluidHighlight: 'rgba(253, 224, 71, 0.38)',
  fluidGlow: 'rgba(249, 115, 22, 0.28)',
  orbHighlight: 'rgba(255, 255, 255, 0.72)',
  orbBody: 'rgba(249, 115, 22, 0.22)',
  orbRim: 'rgba(251, 191, 36, 0.42)',
  particleColor: 'rgba(251, 191, 36, 0.50)',
  mathHero: {
    gradStart: '#0F172A',
    gradMid: '#18181B',
    gradEnd: '#271C15',
    spotlight: '#F97316',
    spotlightOpacity: '0.34',
    borderColor: 'rgba(249, 115, 22, 0.42)',
    specularColor: 'rgba(253, 186, 116, 0.35)',
    meshStroke: 'rgba(251, 146, 60, 0.16)',
    textColor: '#F9FAFB',
    subtextColor: '#CBD5E1',
    iconBg: 'rgba(249, 115, 22, 0.18)',
    iconBorder: 'rgba(251, 146, 60, 0.40)',
    iconColor: '#FB923C',
    tagBg: 'rgba(249, 115, 22, 0.16)',
    tagText: '#FDBA74',
    ctaBg: '#F97316',
    ctaIcon: '#FFFFFF',
  },
  scienceHero: {
    gradStart: '#0F172A',
    gradMid: '#111E22',
    gradEnd: '#0F2928',
    spotlight: '#14B8A6',
    spotlightOpacity: '0.34',
    borderColor: 'rgba(45, 212, 191, 0.40)',
    specularColor: 'rgba(153, 246, 228, 0.32)',
    meshStroke: 'rgba(45, 212, 191, 0.16)',
    textColor: '#F9FAFB',
    subtextColor: '#CBD5E1',
    iconBg: 'rgba(20, 184, 166, 0.18)',
    iconBorder: 'rgba(45, 212, 191, 0.40)',
    iconColor: '#2DD4BF',
    tagBg: 'rgba(20, 184, 166, 0.16)',
    tagText: '#99F6E4',
    ctaBg: '#14B8A6',
    ctaIcon: '#042F2E',
  },
};

/**
 * 3. Orange Theme — Warm vibrant cream & ember 3D fluid ribbons with cohesive sienna/amber Bento cards.
 */
export const orangePalette: ThemePalette = {
  name: 'orange',
  mode: 'light',
  background: '#FFF7ED',
  gradientStart: '#FFF9F3',
  gradientMid: '#FFEDD5',
  gradientEnd: '#FED7AA',
  surface: '#FFFFFF',
  surfaceGlass: 'rgba(255, 255, 255, 0.86)',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#FFEDD5',
  textPrimary: '#1F140E',
  textSecondary: '#7C4A2D',
  textInverse: '#FFFFFF',
  border: '#FED7AA',
  borderStrong: '#EA580C',
  accent: '#F97316',
  accentDeep: '#EA580C',
  accentBright: '#FB923C',
  accentPressed: '#C2410C',
  accentText: '#FFFFFF',
  accentSoft: '#FFEDD5',
  brandOrange: '#F97316',
  brandTeal: '#0D9488',
  brandPurple: '#7C3AED',
  activeNavTint: '#F97316',
  success: '#15803D',
  successBg: '#ECFDF3',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  danger: '#B91C1C',
  dangerBg: '#FEF2F2',
  badgeBg: '#F97316',
  badgeText: '#FFFFFF',
  motionStroke: 'rgba(249, 115, 22, 0.30)',
  wavePrimary: 'rgba(249, 115, 22, 0.32)',
  waveSecondary: 'rgba(251, 146, 60, 0.36)',
  waveTertiary: 'rgba(234, 88, 12, 0.18)',
  fluidHighlight: 'rgba(255, 255, 255, 0.78)',
  fluidGlow: 'rgba(249, 115, 22, 0.32)',
  orbHighlight: 'rgba(255, 255, 255, 0.92)',
  orbBody: 'rgba(251, 146, 60, 0.34)',
  orbRim: 'rgba(249, 115, 22, 0.45)',
  particleColor: 'rgba(234, 88, 12, 0.42)',
  mathHero: {
    gradStart: '#7C2D12',
    gradMid: '#C2410C',
    gradEnd: '#EA580C',
    spotlight: '#FDBA74',
    spotlightOpacity: '0.34',
    borderColor: 'rgba(253, 186, 116, 0.45)',
    specularColor: 'rgba(255, 255, 255, 0.38)',
    meshStroke: 'rgba(255, 237, 213, 0.20)',
    textColor: '#FFFFFF',
    subtextColor: 'rgba(255, 247, 237, 0.88)',
    iconBg: 'rgba(255, 255, 255, 0.16)',
    iconBorder: 'rgba(255, 255, 255, 0.30)',
    iconColor: '#FFFFFF',
    tagBg: 'rgba(255, 255, 255, 0.18)',
    tagText: '#FFEDD5',
    ctaBg: '#FFFFFF',
    ctaIcon: '#C2410C',
  },
  scienceHero: {
    gradStart: '#78350F',
    gradMid: '#B45309',
    gradEnd: '#D97706',
    spotlight: '#FDE68A',
    spotlightOpacity: '0.32',
    borderColor: 'rgba(253, 230, 138, 0.45)',
    specularColor: 'rgba(255, 255, 255, 0.36)',
    meshStroke: 'rgba(254, 243, 199, 0.20)',
    textColor: '#FFFFFF',
    subtextColor: 'rgba(255, 251, 235, 0.88)',
    iconBg: 'rgba(255, 255, 255, 0.16)',
    iconBorder: 'rgba(255, 255, 255, 0.30)',
    iconColor: '#FFFFFF',
    tagBg: 'rgba(255, 255, 255, 0.18)',
    tagText: '#FEF3C7',
    ctaBg: '#FFFFFF',
    ctaIcon: '#B45309',
  },
};

/**
 * 4. Teal Theme (Recommended) — Modern emerald-teal 3D fluid ribbons with cohesive forest-teal & ocean-cyan Bento cards.
 */
export const tealPalette: ThemePalette = {
  name: 'teal',
  mode: 'light',
  background: '#F2FBF9',
  gradientStart: '#F7FCFB',
  gradientMid: '#E6F7F4',
  gradientEnd: '#CCFBF1',
  surface: '#FFFFFF',
  surfaceGlass: 'rgba(255, 255, 255, 0.86)',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#CCFBF1',
  textPrimary: '#111827',
  textSecondary: '#4B635E',
  textInverse: '#FFFFFF',
  border: '#CBECE6',
  borderStrong: '#0F766E',
  accent: '#0D9488',
  accentDeep: '#0F766E',
  accentBright: '#14B8A6',
  accentPressed: '#115E59',
  accentText: '#FFFFFF',
  accentSoft: '#CCFBF1',
  brandOrange: '#F97316',
  brandTeal: '#0D9488',
  brandPurple: '#7C3AED',
  activeNavTint: '#0D9488',
  success: '#0F8A5F',
  successBg: '#E6F7F0',
  warning: '#B45309',
  warningBg: '#FFFBEB',
  danger: '#B91C1C',
  dangerBg: '#FEF2F2',
  badgeBg: '#0D9488',
  badgeText: '#FFFFFF',
  motionStroke: 'rgba(13, 148, 136, 0.28)',
  wavePrimary: 'rgba(13, 148, 136, 0.26)',
  waveSecondary: 'rgba(20, 184, 166, 0.30)',
  waveTertiary: 'rgba(15, 118, 110, 0.16)',
  fluidHighlight: 'rgba(255, 255, 255, 0.82)',
  fluidGlow: 'rgba(20, 184, 166, 0.32)',
  orbHighlight: 'rgba(255, 255, 255, 0.92)',
  orbBody: 'rgba(20, 184, 166, 0.30)',
  orbRim: 'rgba(13, 148, 136, 0.42)',
  particleColor: 'rgba(13, 148, 136, 0.42)',
  mathHero: {
    gradStart: '#064E3B',
    gradMid: '#0F766E',
    gradEnd: '#0D9488',
    spotlight: '#5EEAD4',
    spotlightOpacity: '0.32',
    borderColor: 'rgba(94, 234, 212, 0.42)',
    specularColor: 'rgba(255, 255, 255, 0.38)',
    meshStroke: 'rgba(204, 251, 241, 0.20)',
    textColor: '#FFFFFF',
    subtextColor: 'rgba(240, 253, 250, 0.86)',
    iconBg: 'rgba(255, 255, 255, 0.16)',
    iconBorder: 'rgba(255, 255, 255, 0.30)',
    iconColor: '#FFFFFF',
    tagBg: 'rgba(255, 255, 255, 0.16)',
    tagText: '#CCFBF1',
    ctaBg: '#FFFFFF',
    ctaIcon: '#0F766E',
  },
  scienceHero: {
    gradStart: '#0C4A6E',
    gradMid: '#155E75',
    gradEnd: '#0891B2',
    spotlight: '#67E8F9',
    spotlightOpacity: '0.30',
    borderColor: 'rgba(103, 232, 249, 0.40)',
    specularColor: 'rgba(255, 255, 255, 0.36)',
    meshStroke: 'rgba(207, 250, 254, 0.20)',
    textColor: '#FFFFFF',
    subtextColor: 'rgba(236, 254, 255, 0.86)',
    iconBg: 'rgba(255, 255, 255, 0.16)',
    iconBorder: 'rgba(255, 255, 255, 0.30)',
    iconColor: '#FFFFFF',
    tagBg: 'rgba(255, 255, 255, 0.16)',
    tagText: '#CFFAFE',
    ctaBg: '#FFFFFF',
    ctaIcon: '#155E75',
  },
};

// Backwards-compatible aliases
export const lightPalette = whitePalette;
export const darkPalette = blackPalette;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const touchTarget = {
  minHeight: 48,
  minWidth: 48,
} as const;

export const typography = {
  display: { fontSize: 26, lineHeight: 34, fontWeight: '800' as const, letterSpacing: -0.4 },
  h1: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.2 },
  h2: { fontSize: 18, lineHeight: 26, fontWeight: '700' as const },
  h3: { fontSize: 16, lineHeight: 24, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 23, fontWeight: '400' as const },
  bodyMedium: { fontSize: 15, lineHeight: 23, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 19, fontWeight: '500' as const },
  overline: { fontSize: 11, lineHeight: 16, fontWeight: '700' as const, letterSpacing: 0.8 },
};
