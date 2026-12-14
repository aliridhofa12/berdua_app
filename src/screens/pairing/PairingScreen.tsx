import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card } from '../../components/Card';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { logoutUser } from '../../services/authService';
import { pairWithInviteCode } from '../../services/coupleService';
import { AppColors, radii, spacing } from '../../theme/theme';
import { useResponsiveLayout } from '../../utils/responsive';

export function PairingScreen() {
  const { authUser, userProfile, skipPairing, refreshProfile } = useAuth();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { authContainerStyle, horizontalPadding } = useResponsiveLayout();
  const [partnerCode, setPartnerCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myCode = userProfile?.inviteCode ?? '------';

  const handleCopyCode = async () => {
    if (!userProfile?.inviteCode) return;
    await Clipboard.setStringAsync(userProfile.inviteCode);
    Alert.alert('Tersalin', `Kode ${userProfile.inviteCode} berhasil disalin.`);
  };

  const handleShareCode = async () => {
    if (!userProfile?.inviteCode) return;
    await Share.share({
      message: `Yuk gabung di aplikasi Berdua! Masukkan kode undangan pasanganku: ${userProfile.inviteCode}`,
    });
  };

  const handlePair = async () => {
    if (!authUser) return;
    setError(null);
    setLoading(true);
    try {
      await pairWithInviteCode(authUser.id, partnerCode);
      await refreshProfile();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menghubungkan pasangan.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            authContainerStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Text style={styles.greeting}>
              Halo, {userProfile?.displayName ?? 'Sayang'}!
            </Text>
            <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
              <Ionicons name="log-out-outline" size={18} color={colors.danger} />
              <Text style={styles.logoutText}>Keluar</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.hero}>
            <View style={styles.heartCircle}>
              <Ionicons name="link" size={32} color={colors.primary} />
            </View>
            <Text style={styles.title}>Hubungkan dengan Pasangan</Text>
            <Text style={styles.subtitle}>
              Bagikan kode undanganmu ke pasangan, atau masukkan kode milik
              pasanganmu di bawah ini.
            </Text>
          </View>

          <Card style={styles.card}>
            <Text style={styles.sectionLabel}>KODE UNDANGAN KAMU</Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{myCode}</Text>
            </View>

            <View style={styles.rowBtns}>
              <PrimaryButton
                title="Salin Kode"
                variant="outline"
                onPress={handleCopyCode}
                style={styles.halfBtn}
              />
              <PrimaryButton
                title="Bagikan"
                variant="secondary"
                onPress={handleShareCode}
                style={styles.halfBtn}
              />
            </View>
          </Card>

          <Card style={styles.card}>
            <Text style={styles.sectionLabel}>MASUKKAN KODE PASANGAN</Text>
            <TextInput
              value={partnerCode}
              onChangeText={(val) => setPartnerCode(val.toUpperCase())}
              placeholder="Contoh: A7K9M2"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              maxLength={8}
              style={styles.codeInput}
            />

            {error && <Text style={styles.errorText}>{error}</Text>}

            <PrimaryButton
              title="Hubungkan Sekarang ❤️"
              onPress={handlePair}
              loading={loading}
            />
          </Card>

          <View style={styles.skipWrap}>
            <PrimaryButton
              title="Lewati Dulu, Masuk ke Aplikasi →"
              variant="outline"
              onPress={skipPairing}
            />
            <Text style={styles.skipHint}>
              Kamu bisa menghubungkan akun pasangan kapan saja lewat Beranda atau
              menu Profil.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: spacing.lg,
    flexGrow: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  greeting: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.full,
    backgroundColor: colors.dangerLight,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  heartCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  card: {
    marginBottom: spacing.md,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  codeBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  codeText: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.primaryDark,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  halfBtn: {
    flex: 1,
  },
  codeInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
    color: colors.text,
    marginBottom: spacing.md,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  skipWrap: {
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  skipHint: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
    lineHeight: 18,
  },
});
