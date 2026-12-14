import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { radii, spacing } from '../theme/theme';

interface SetupRequiredBannerProps {
  title: string;
  message: string;
}

export function SetupRequiredBanner({
  title,
  message,
}: SetupRequiredBannerProps) {
  const { colors, isDark } = useAppTheme();

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.warningLight,
          borderColor: isDark ? '#6E4E1B' : '#FAD7A0',
        },
      ]}
    >
      <Ionicons
        name="warning-outline"
        size={20}
        color={colors.warning}
        style={styles.icon}
      />
      <View style={styles.content}>
        <Text
          style={[styles.title, { color: isDark ? '#FAD7A0' : '#9A6305' }]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.message,
            { color: isDark ? '#E8C58E' : '#7E5109' },
          ]}
        >
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
    alignItems: 'flex-start',
  },
  icon: {
    marginRight: spacing.sm,
    marginTop: 2,
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    lineHeight: 17,
  },
});
