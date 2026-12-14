import { ViewStyle } from 'react-native';

export const lightColors = {
  background: '#FFF9F7',
  surface: '#FFFFFF',
  surfaceAlt: '#FFF0F3',
  primary: '#E85D75',
  primaryDark: '#C8435C',
  primaryLight: '#FDE2E7',
  secondary: '#6C5CE7',
  secondaryLight: '#EDE9FE',
  text: '#23192D',
  textSecondary: '#6E637A',
  textMuted: '#9E93A8',
  border: '#F2E2E5',
  success: '#2ECC71',
  successLight: '#E8F8F0',
  warning: '#F39C12',
  warningLight: '#FEF5E7',
  danger: '#E74C3C',
  dangerLight: '#FDEDEC',
  white: '#FFFFFF',
  backdrop: 'rgba(35, 25, 45, 0.45)',
} as const;

export const darkColors: AppColors = {
  background: '#12101A',
  surface: '#1C1929',
  surfaceAlt: '#271E33',
  primary: '#F06A82',
  primaryDark: '#FF98AA',
  primaryLight: '#3B2030',
  secondary: '#9385FF',
  secondaryLight: '#28234A',
  text: '#F7F4FA',
  textSecondary: '#BEB5CC',
  textMuted: '#8B819B',
  border: '#2E283D',
  success: '#3DDC84',
  successLight: '#1B3328',
  warning: '#F5B041',
  warningLight: '#352A1B',
  danger: '#FF6B6B',
  dangerLight: '#3B1E24',
  white: '#FFFFFF',
  backdrop: 'rgba(8, 6, 14, 0.72)',
};

export interface AppColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  primary: string;
  primaryDark: string;
  primaryLight: string;
  secondary: string;
  secondaryLight: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  success: string;
  successLight: string;
  warning: string;
  warningLight: string;
  danger: string;
  dangerLight: string;
  white: string;
  backdrop: string;
}

// Kompatibilitas mundur untuk modul yang masih mengimpor `colors` langsung
export const colors = lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

export const radii = {
  sm: 10,
  md: 16,
  lg: 22,
  full: 999,
} as const;

export const cardShadow: ViewStyle = {
  shadowColor: '#23192D',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.06,
  shadowRadius: 12,
  elevation: 3,
};

export const NOTE_COLORS = [
  '#FFF0F3',
  '#FFF7E6',
  '#EEF2FF',
  '#ECFDF5',
  '#FDF2F8',
] as const;

const DARK_NOTE_MAP: Record<string, string> = {
  '#FFF0F3': '#2D1E26',
  '#FFF7E6': '#2C251B',
  '#EEF2FF': '#1F233A',
  '#ECFDF5': '#1B2D26',
  '#FDF2F8': '#2D1E2D',
};

export function resolveNoteBackground(hex: string | undefined, isDark: boolean): string {
  const base = hex || NOTE_COLORS[0];
  if (!isDark) return base;
  return DARK_NOTE_MAP[base.toUpperCase()] ?? '#241E30';
}
