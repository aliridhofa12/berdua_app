import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppLock } from '../context/AppLockContext';
import { useAppTheme } from '../context/ThemeContext';
import { radii, spacing } from '../theme/theme';
import { PrimaryButton } from './PrimaryButton';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export function AppLockOverlay() {
  const {
    isLocked,
    hasPin,
    biometricAvailable,
    verifyPinAndUnlock,
    unlockWithBiometrics,
  } = useAppLock();
  const { colors } = useAppTheme();

  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLocked) {
      setPin('');
      setPinError(null);
      return;
    }

    if (biometricAvailable) {
      unlockWithBiometrics().catch(() => {});
    }
  }, [isLocked, biometricAvailable, unlockWithBiometrics]);

  if (!isLocked) {
    return null;
  }

  const handleDigitPress = (val: string) => {
    setPinError(null);
    if (val === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    if (!val || pin.length >= 4) return;

    const nextPin = `${pin}${val}`;
    setPin(nextPin);
    if (nextPin.length === 4) {
      const ok = verifyPinAndUnlock(nextPin);
      if (!ok) {
        setPinError('PIN salah. Coba lagi.');
        setPin('');
      }
    }
  };

  return (
    <View style={[styles.overlay, { backgroundColor: colors.background }]}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <View
            style={[
              styles.lockBadge,
              { backgroundColor: colors.primaryLight },
            ]}
          >
            <Ionicons name="lock-closed" size={34} color={colors.primary} />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>
            Berdua Terkunci
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {hasPin
              ? 'Masukkan 4 digit PIN atau gunakan sidik jari untuk membuka'
              : 'Verifikasi sidik jari atau kunci perangkatmu untuk masuk'}
          </Text>

          {hasPin && (
            <>
              <View style={styles.dotsRow}>
                {[0, 1, 2, 3].map((idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.pinDot,
                      { borderColor: colors.primary },
                      idx < pin.length && { backgroundColor: colors.primary },
                    ]}
                  />
                ))}
              </View>

              {pinError && (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {pinError}
                </Text>
              )}

              <View style={styles.keypad}>
                {DIGITS.map((digit, index) => {
                  if (!digit) {
                    return <View key={`empty-${index}`} style={styles.keyEmpty} />;
                  }
                  return (
                    <TouchableOpacity
                      key={digit}
                      onPress={() => handleDigitPress(digit)}
                      activeOpacity={0.7}
                      style={[
                        styles.keyBtn,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {digit === 'del' ? (
                        <Ionicons
                          name="backspace-outline"
                          size={22}
                          color={colors.text}
                        />
                      ) : (
                        <Text style={[styles.keyText, { color: colors.text }]}>
                          {digit}
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {biometricAvailable && (
            <PrimaryButton
              title="Buka dengan Sidik Jari 🔐"
              onPress={() => {
                unlockWithBiometrics().catch(() => {});
              }}
              style={styles.bioBtn}
            />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    elevation: 9999,
  },
  safe: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  lockBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: spacing.lg,
    lineHeight: 19,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: spacing.md,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  keypad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 248,
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: spacing.lg,
  },
  keyBtn: {
    width: 72,
    height: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyEmpty: {
    width: 72,
    height: 54,
  },
  keyText: {
    fontSize: 20,
    fontWeight: '700',
  },
  bioBtn: {
    minWidth: 220,
  },
});
