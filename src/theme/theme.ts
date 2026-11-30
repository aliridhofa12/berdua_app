import { ViewStyle } from 'react-native';

export const colors = {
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
} as const;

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
