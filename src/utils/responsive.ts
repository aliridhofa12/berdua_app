import { ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '../theme/theme';

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const isCompactWidth = width < 360;
  const isLandscape = width > height;
  const isWideScreen = width >= 600;
  const horizontalPadding = isCompactWidth ? spacing.sm : spacing.md;

  const contentContainerStyle: ViewStyle = {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  };

  const authContainerStyle: ViewStyle = {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  };

  const modalSheetStyle: ViewStyle = {
    width: '100%',
    maxWidth: isWideScreen ? 540 : undefined,
    alignSelf: 'center',
    maxHeight: Math.round(height * 0.86),
    paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.sm),
  };

  const dialogCardStyle: ViewStyle = {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    maxHeight: Math.round(height * 0.85),
  };

  const gridColumns = isWideScreen ? 6 : isCompactWidth ? 3 : 4;

  return {
    width,
    height,
    insets,
    isCompactWidth,
    isLandscape,
    isWideScreen,
    horizontalPadding,
    gridColumns,
    contentContainerStyle,
    authContainerStyle,
    modalSheetStyle,
    dialogCardStyle,
  };
}
