import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '../theme/theme';

interface SetupRequiredBannerProps {
  title: string;
  message: string;
}

export function SetupRequiredBanner({
  title,
  message,
}: SetupRequiredBannerProps) {
  return (
    <View style={styles.banner}>
      <Ionicons
        name="warning-outline"
        size={20}
        color={colors.warning}
        style={styles.icon}
      />
      <View style={styles.content}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: '#FAD7A0',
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
    color: '#9A6305',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    color: '#7E5109',
    lineHeight: 17,
  },
});
