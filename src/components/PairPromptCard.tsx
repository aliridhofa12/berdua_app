import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { colors, radii, spacing } from '../theme/theme';
import { Card } from './Card';
import { PrimaryButton } from './PrimaryButton';

interface PairPromptCardProps {
  title?: string;
  description: string;
  compact?: boolean;
}

export function PairPromptCard({
  title = 'Belum Terhubung dengan Pasangan',
  description,
  compact = false,
}: PairPromptCardProps) {
  const { userProfile, openPairingScreen } = useAuth();

  if (compact) {
    return (
      <Card style={styles.compactCard}>
        <View style={styles.compactRow}>
          <View style={styles.compactIcon}>
            <Ionicons name="link" size={20} color={colors.primary} />
          </View>
          <View style={styles.compactTextWrap}>
            <Text style={styles.compactTitle}>{title}</Text>
            <Text style={styles.compactDesc}>{description}</Text>
            {!!userProfile?.inviteCode && (
              <Text style={styles.compactCode}>
                Kode undanganmu: {userProfile.inviteCode}
              </Text>
            )}
          </View>
        </View>
        <PrimaryButton
          title="Hubungkan Pasangan ❤️"
          onPress={openPairingScreen}
          style={styles.compactBtn}
        />
      </Card>
    );
  }

  return (
    <Card style={styles.fullCard}>
      <View style={styles.fullIconWrap}>
        <Ionicons name="heart-half" size={34} color={colors.primary} />
      </View>
      <Text style={styles.fullTitle}>{title}</Text>
      <Text style={styles.fullDesc}>{description}</Text>
      {!!userProfile?.inviteCode && (
        <View style={styles.codePill}>
          <Text style={styles.codePillLabel}>KODE UNDANGANMU</Text>
          <Text style={styles.codePillValue}>{userProfile.inviteCode}</Text>
        </View>
      )}
      <PrimaryButton
        title="Hubungkan Pasangan Sekarang ❤️"
        onPress={openPairingScreen}
        style={styles.fullBtn}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  compactCard: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.primaryLight,
    marginBottom: spacing.md,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  compactIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  compactTextWrap: {
    flex: 1,
  },
  compactTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  compactDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  compactCode: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    marginTop: 4,
  },
  compactBtn: {
    marginTop: 4,
  },
  fullCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  fullIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  fullTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  fullDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },
  codePill: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  codePillLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
  },
  codePillValue: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 4,
    color: colors.primaryDark,
    marginTop: 2,
  },
  fullBtn: {
    alignSelf: 'stretch',
    marginTop: spacing.lg,
  },
});
